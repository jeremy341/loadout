import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/platform/db";
import { canWriteAsViewer, readViewer } from "@/lib/platform/session";
import { checkLimit, rateLimitHeaders } from "@/lib/platform/rate-limit-db";
import {
  buildAuthorizeUrl,
  codeChallenge,
  hackatimeOAuthConfig,
  HACKATIME_NONCE_COOKIE,
  HACKATIME_PKCE_COOKIE,
} from "@/lib/platform/hackatime/oauth";
import { startOAuthAttempt } from "@/lib/platform/hackatime/oauth-data";

export const dynamic = "force-dynamic";

const START_PER_MINUTE = { limit: 10, windowMs: 60_000 } as const;

function errorResponse(status: number, code: string) {
  return NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
}
function sameOrigin(request: Request, redirectUri: string): boolean {
  return request.headers.get("origin") === new URL(redirectUri).origin;
}

export async function POST(request: Request) {
  if (!databaseConfigured()) return errorResponse(503, "not_configured");
  const viewer = await readViewer();
  if (!viewer) return errorResponse(404, "not_found");
  // Impersonation is read-only: staff acting as a builder cannot link an account to the builder.
  if (!canWriteAsViewer(viewer)) return errorResponse(403, "read_only");
  const config = hackatimeOAuthConfig();
  if (!config) return errorResponse(503, "not_configured");
  if (!sameOrigin(request, config.redirectUri)) return errorResponse(403, "origin_rejected");

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || (body as { consented?: unknown }).consented !== true) {
    return errorResponse(400, "consent_required");
  }

  try {
    const limit = await checkLimit({
      key: `hackatime-oauth-start:${viewer.id}:minute`,
      ...START_PER_MINUTE,
    });
    if (!limit.ok) {
      return NextResponse.json({ error: "rate_limited" }, {
        status: 429,
        headers: { ...rateLimitHeaders(limit), "Cache-Control": "no-store" },
      });
    }
    const attempt = await startOAuthAttempt(viewer.id, true, config.pkce);
    if (!attempt.ok) return errorResponse(403, attempt.code);
    const challenge = attempt.codeVerifier ? codeChallenge(attempt.codeVerifier) : undefined;
    const response = NextResponse.json({ authorizeUrl: buildAuthorizeUrl(config, attempt.state, challenge) }, {
      headers: { ...rateLimitHeaders(limit), "Cache-Control": "no-store" },
    });
    const cookieOptions = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth/hackatime",
      expires: attempt.expiresAt,
    };
    response.cookies.set(HACKATIME_NONCE_COOKIE, attempt.nonce, cookieOptions);
    if (attempt.codeVerifier) response.cookies.set(HACKATIME_PKCE_COOKIE, attempt.codeVerifier, cookieOptions);
    else response.cookies.delete({ name: HACKATIME_PKCE_COOKIE, path: "/api/auth/hackatime" });
    return response;
  } catch {
    return errorResponse(503, "server_error");
  }
}
