import { NextResponse } from "next/server";
import { databaseConfigured, db } from "@/lib/platform/db";
import { bindIdentity, consumeAttempt, exchangeCode, fetchIdentity } from "@/lib/platform/hca-actions";
import { sealShipTo } from "@/lib/platform/ship-to";
import {
  hcaAddressOn,
  hcaConfigFor,
  REVIEW_LOGIN_PATH,
  NONCE_COOKIE,
  PKCE_COOKIE,
  SIGN_IN_ERROR_MESSAGES,
  signInErrorPath,
  type SignInError,
} from "@/lib/platform/hca";
import { createSession, ownerEmails, secondPassEmails, SESSION_COOKIE, sessionCookieOptions } from "@/lib/platform/session";
import { resolvePersonAccess } from "@/lib/reviewer/access";
import { isReviewHost } from "@/lib/reviewer/host";

export const dynamic = "force-dynamic";

async function isStaff(personId: string): Promise<boolean> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { id: true, email: true, roles: { select: { role: true } } } });
  if (!person) return false;
  return resolvePersonAccess({ id: person.id, email: person.email, roles: person.roles.map((g) => g.role) }, ownerEmails(), secondPassEmails()) !== null;
}

// Asked before anything is written, so a visitor who isn't staff leaves no account behind.
async function mayBeStaff(identity: { id: string; email: string | null; verificationStatus: string | null }): Promise<boolean> {
  const rows = await db().person.findMany({
    where: { OR: [{ hcaId: identity.id }, ...(identity.email ? [{ email: identity.email }] : [])] },
    select: { id: true },
  });
  for (const row of rows) if (await isStaff(row.id)) return true;
  // Someone with no account yet can only be staff by an email on the owner or second-pass lists, which must be verified.
  if (rows.length || !identity.email || identity.verificationStatus !== "verified") return false;
  return resolvePersonAccess({ id: "", email: identity.email, roles: [] }, ownerEmails(), secondPassEmails()) !== null;
}

function cookieFrom(request: Request, wanted: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === wanted) return rest.join("=") || null;
  }
  return null;
}

function validCodeVerifier(value: string | null): value is string {
  return value !== null && value.length >= 43 && value.length <= 128 && /^[A-Za-z0-9._~-]+$/.test(value);
}

function originFrom(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return null;
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function callbackOrigin(request: Request, redirectUri: string | undefined): string | null {
  if (redirectUri) return originFrom(redirectUri);
  if (process.env.NODE_ENV === "production") return originFrom(process.env.NEXT_PUBLIC_LOADOUT_SITE_URL);
  return originFrom(process.env.NEXT_PUBLIC_LOADOUT_SITE_URL)
    ?? originFrom(process.env.HCA_REDIRECT_URI)
    ?? new URL(request.url).origin;
}

function errorResponse(origin: string | null, code: SignInError, review: boolean): Response {
  if (!origin) {
    const response = new NextResponse(SIGN_IN_ERROR_MESSAGES.not_configured, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
    response.cookies.delete({ name: NONCE_COOKIE, path: "/api/auth/hackclub" });
    response.cookies.delete({ name: PKCE_COOKIE, path: "/api/auth/hackclub/callback" });
    return response;
  }
  const response = NextResponse.redirect(new URL(review ? `${REVIEW_LOGIN_PATH}?error=${code}` : signInErrorPath(code), origin), 303);
  response.cookies.delete({ name: NONCE_COOKIE, path: "/api/auth/hackclub" });
  response.cookies.delete({ name: PKCE_COOKIE, path: "/api/auth/hackclub/callback" });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function completeCallback(request: Request, config: NonNullable<ReturnType<typeof hcaConfigFor>>, origin: string | null, review: boolean) {
  const fail = (code: SignInError) => errorResponse(origin, code, review);
  const params = new URL(request.url).searchParams;
  const attempt = await consumeAttempt(params.get("state"), cookieFrom(request, NONCE_COOKIE));
  if (!attempt.ok) return fail(attempt.error);
  if (params.get("error")) return fail("denied");
  const code = params.get("code");
  if (!code || code.length > 2000) return fail("invalid_state");

  const cookieVerifier = cookieFrom(request, PKCE_COOKIE);
  if (config.pkceEnabled && !validCodeVerifier(cookieVerifier)) return fail("invalid_state");
  const codeVerifier = validCodeVerifier(cookieVerifier) ? cookieVerifier : undefined;
  const token = await exchangeCode(config, code, codeVerifier);
  if ("error" in token) return fail(token.error);
  const fetched = await fetchIdentity(config, token.accessToken);
  if ("error" in fetched) return fail(fetched.error);
  if (review && !(await mayBeStaff(fetched.identity))) return fail("not_staff");
  const bound = await bindIdentity(fetched.identity);
  if ("error" in bound) return fail(bound.error);
  // As Pixl's dashboard: only the staff team gets a session on the review site.
  if (review && !(await isStaff(bound.personId))) return fail("not_staff");

  // The address is sealed onto the session only when the scope is on; sealShipTo stores nothing without LOADOUT_PII_KEY.
  const shipTo = hcaAddressOn() ? sealShipTo(fetched.identity.shipTo) : null;
  const { token: sessionToken, expires } = await createSession(bound.personId, new Date(), shipTo);
  const response = NextResponse.redirect(new URL(review ? "/" : "/dashboard", origin ?? config.redirectUri), 303);
  // The review cookie never carries a Domain, so it stays on the review host.
  const cookieEnv = review ? { ...process.env, SESSION_COOKIE_DOMAIN: "" } : process.env;
  response.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions(expires, cookieEnv));
  response.cookies.delete({ name: NONCE_COOKIE, path: "/api/auth/hackclub" });
  response.cookies.delete({ name: PKCE_COOKIE, path: "/api/auth/hackclub/callback" });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

// Finishes a Hack Club Auth sign-in: checks the state and the browser nonce, trades the code for a token, reads the identity,
// binds it to one Person and opens a session. Every failure goes back to the sign-in page with a short code.
export async function GET(request: Request) {
  const review = isReviewHost(request.headers.get("host"));
  const config = hcaConfigFor(review);
  // A registered redirect or configured public site chooses the failure origin; production never trusts the request host.
  const origin = callbackOrigin(request, config?.redirectUri);
  if (!config) return errorResponse(origin, "not_configured", review);
  if (!databaseConfigured()) return errorResponse(origin, "not_configured", review);
  try {
    return await completeCallback(request, config, origin, review);
  } catch {
    console.error("hca sign-in callback failed");
    return errorResponse(origin, "server_error", review);
  }
}
