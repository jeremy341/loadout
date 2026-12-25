import { NextResponse } from "next/server";
import { clientIp, UNKNOWN_IP } from "@/lib/platform/client-ip";
import { SIGN_IN_PATH, type SignInError } from "@/lib/platform/hca";
import {
  PLATFORM_GATE_COOKIE,
  platformGateCookieOptions,
  platformGateEnabled,
  platformUnlockLasts,
  shortPlatformGateToken,
} from "@/lib/platform/platform-gate";
import { publicUrl } from "@/lib/platform/public-origin";
import { checkLimit, rateLimitHeaders } from "@/lib/platform/rate-limit-db";
import { sameOrigin } from "@/lib/platform/same-origin";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/platform/session";
import { createSponsorGuest, deleteExpiredSponsorGuests } from "@/lib/platform/sponsor-account";
import { checkSponsorPassword, SPONSOR_TTL_MS, sponsorLoginEnabled } from "@/lib/platform/sponsor-login";

export const dynamic = "force-dynamic";

// POST /api/auth/sponsor   takes the shared sponsor password and opens a session for a new private sponsor guest account that, with its
// session and everything it writes, is deleted after 20 minutes (sponsor-account.ts, the sponsor-cleanup job). Off unless
// LOADOUT_SPONSOR_PASSWORD is set to 12 characters or more. When the shared platform gate is on, the sponsor password also sets the
// gate cookie, so a sponsor needs one password. That unlock ends with the guest account; a longer one the visitor already holds is kept. Guesses are rate limited per IP, as on the access-password route; a wrong password
// gets one generic message and nothing that was typed is echoed back.
const SPONSOR_PER_MINUTE = { limit: 10, windowMs: 60_000 } as const;
const SHARED_PER_MINUTE = { limit: 100, windowMs: 60_000 } as const;

const back = (request: Request, code: SignInError, init?: ResponseInit) =>
  NextResponse.redirect(publicUrl(request, `${SIGN_IN_PATH}?tab=sponsor&error=${code}`), { status: 303, ...init });

// The per-IP guess limit, or a response that ends the request: throttled, or failed closed when the limit store is down.
async function guessLimit(request: Request): Promise<Response | null> {
  const ip = clientIp(request);
  const rate = ip === UNKNOWN_IP ? SHARED_PER_MINUTE : SPONSOR_PER_MINUTE;
  try {
    const limit = await checkLimit({ key: `sponsor-login:${ip}:minute`, ...rate });
    return limit.ok ? null : back(request, "throttled", { headers: { ...rateLimitHeaders(limit), "Cache-Control": "no-store" } });
  } catch {
    // No rate-limit store means no way to stop guessing: fail closed with the generic message.
    return back(request, "sponsor_failed");
  }
}

// A new guest account, after sweeping the ones past their time, or null when the database is not reachable.
async function newGuest(now: Date): Promise<string | null> {
  try {
    // Sweep first, so guests that are past their time go whenever a new one arrives, even between job runs.
    await deleteExpiredSponsorGuests(now).catch(() => undefined);
    return await createSponsorGuest();
  } catch {
    return null;
  }
}

// Refuses a cross-site post outright, and sends people back to sign-in while the sponsor login is off.
function closed(request: Request): Response | null {
  if (!sameOrigin(request)) return new NextResponse("Forbidden", { status: 403 });
  if (!sponsorLoginEnabled()) return NextResponse.redirect(publicUrl(request, SIGN_IN_PATH), 303);
  return null;
}

async function passwordMatches(request: Request): Promise<boolean> {
  const form = await request.formData().catch(() => null);
  return checkSponsorPassword(form?.get("password"));
}

function holdsLongerUnlock(request: Request, seconds: number): boolean {
  const prefix = `${PLATFORM_GATE_COOKIE}=`;
  const cookies = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim());
  return cookies.some((part) => part.startsWith(prefix) && platformUnlockLasts(part.slice(prefix.length), seconds));
}

// The guest's session cookie, and the platform gate cookie when the gate is on, on the redirect into the dashboard.
async function signedIn(request: Request, personId: string, now: Date): Promise<Response> {
  const { token, expires } = await createSession(personId, now, null, SPONSOR_TTL_MS);
  const response = NextResponse.redirect(publicUrl(request, "/dashboard/projects"), 303);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expires));
  const unlockSeconds = SPONSOR_TTL_MS / 1000;
  if (platformGateEnabled() && !holdsLongerUnlock(request, unlockSeconds)) {
    response.cookies.set(PLATFORM_GATE_COOKIE, shortPlatformGateToken(unlockSeconds), { ...platformGateCookieOptions(), maxAge: unlockSeconds });
  }
  return response;
}

export async function POST(request: Request) {
  const refused = closed(request) ?? (await guessLimit(request));
  if (refused) return refused;
  if (!(await passwordMatches(request))) return back(request, "sponsor_failed");

  const now = new Date();
  const personId = await newGuest(now);
  if (!personId) return back(request, "server_error");
  return signedIn(request, personId, now);
}
