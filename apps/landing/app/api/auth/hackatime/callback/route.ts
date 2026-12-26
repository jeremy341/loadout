import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/platform/db";
import { publicOrigin } from "@/lib/platform/public-origin";
import { canWriteAsViewer, readViewer } from "@/lib/platform/session";
import { syncPerson } from "@/lib/platform/hackatime/data";
import {
  exchangeConsentedIdentity,
  hackatimeOAuthConfig,
  HACKATIME_NONCE_COOKIE,
  HACKATIME_PKCE_COOKIE,
} from "@/lib/platform/hackatime/oauth";
import { completeOAuthLink, consumeOAuthAttempt, deleteOAuthAttempt } from "@/lib/platform/hackatime/oauth-data";

export const dynamic = "force-dynamic";

type CallbackStatus =
  | "connected"
  | "sync-failed"
  | "not-configured"
  | "server-error"
  | "session-expired"
  | "read-only"
  | "invalid-state"
  | "denied"
  | "provider-failed"
  | "in-use"
  | "other-account";

function cookieValue(request: Request, wanted: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === wanted) return rest.join("=") || null;
  }
  return null;
}

function callbackResponse(request: Request, redirectUri: string | null, status: CallbackStatus) {
  const origin = redirectUri ? new URL(redirectUri).origin : publicOrigin(request);
  const response = NextResponse.redirect(new URL(`/dashboard/projects/new?hackatime=${status}`, origin), 303);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.delete({ name: HACKATIME_NONCE_COOKIE, path: "/api/auth/hackatime" });
  response.cookies.delete({ name: HACKATIME_PKCE_COOKIE, path: "/api/auth/hackatime" });
  return response;
}

export async function GET(request: Request) {
  const config = hackatimeOAuthConfig();
  const redirectUri = config?.redirectUri ?? null;
  const fail = (status: CallbackStatus) => callbackResponse(request, redirectUri, status);
  if (!config) return fail("not-configured");
  if (!databaseConfigured()) return fail("server-error");
  // A database or provider error anywhere below still redirects, which also clears the nonce and PKCE cookies.
  try {
    return await completeCallback(request, config, fail);
  } catch {
    return fail("server-error");
  }
}

async function completeCallback(
  request: Request,
  config: NonNullable<ReturnType<typeof hackatimeOAuthConfig>>,
  fail: (status: CallbackStatus) => Response,
): Promise<Response> {
  const viewer = await readViewer();
  if (!viewer) return fail("session-expired");
  // Impersonation is read-only: the attempt is left to expire rather than linked to the builder.
  if (!canWriteAsViewer(viewer)) return fail("read-only");

  const params = new URL(request.url).searchParams;
  const consumed = await consumeOAuthAttempt(params.get("state"), cookieValue(request, HACKATIME_NONCE_COOKIE), viewer.id);
  if (!consumed.ok) return fail(consumed.code === "consent-required" ? "provider-failed" : "invalid-state");
  if (params.get("error")) {
    await deleteOAuthAttempt(consumed.attempt.id);
    return fail("denied");
  }
  const code = params.get("code");
  if (!code || code.length > 2_000) {
    await deleteOAuthAttempt(consumed.attempt.id);
    return fail("invalid-state");
  }

  const verified = await exchangeConsentedIdentity(config, {
    attempt: consumed.attempt,
    code,
    verifier: cookieValue(request, HACKATIME_PKCE_COOKIE),
  });
  if (!verified.ok) {
    await deleteOAuthAttempt(consumed.attempt.id);
    return fail("provider-failed");
  }
  const linked = await completeOAuthLink({
    attemptId: consumed.attempt.id,
    personId: viewer.id,
    hackatimeUserId: verified.value.hackatimeUserId,
    tokens: verified.value.tokens,
  });
  if (!linked.ok) {
    await deleteOAuthAttempt(consumed.attempt.id);
    return fail(linked.code === "in-use" || linked.code === "other-account" ? linked.code : "provider-failed");
  }
  try {
    const synced = await syncPerson(viewer.id, new Date());
    return fail(synced.ok ? "connected" : "sync-failed");
  } catch {
    return fail("sync-failed");
  }
}
