import { NextResponse } from "next/server";
import { clientIp, UNKNOWN_IP } from "@/lib/platform/client-ip";
import { databaseConfigured } from "@/lib/platform/db";
import { startAttempt } from "@/lib/platform/hca-actions";
import {
  buildAuthorizeUrl,
  hcaConfigFor,
  REVIEW_LOGIN_PATH,
  newRandom,
  NONCE_COOKIE,
  PKCE_COOKIE,
  pkceChallenge,
  SIGN_IN_PATH,
  signInErrorPath,
  type SignInError,
} from "@/lib/platform/hca";
import { isReviewHost } from "@/lib/reviewer/host";
import { publicUrl } from "@/lib/platform/public-origin";
import { hasPlatformUnlock } from "@/lib/platform/platform-gate";
import { checkLimit, rateLimitHeaders } from "@/lib/platform/rate-limit-db";

export const dynamic = "force-dynamic";

// Starting a sign-in writes a LoginAttempt row, so throttle it like any other public write. Known addresses get their own bucket;
// when no proxy is trusted every caller shares one larger "unknown" bucket (lib/platform/client-ip.ts).
const START_PER_MINUTE = { limit: 10, windowMs: 60_000 } as const;
const SHARED_PER_MINUTE = { limit: 200, windowMs: 60_000 } as const;

// Begins a Hack Club Auth sign-in. Without the app keys nothing is sent anywhere: the person lands on the sign-in page,
// which says sign-in is not set up.
export async function GET(request: Request) {
  // A direct call to this route must not skip the shared-password step shown on the sign-in page.
  const review = isReviewHost(request.headers.get("host"));
  const config = hcaConfigFor(review);
  if (!(review && config) && !(await hasPlatformUnlock())) return NextResponse.redirect(publicUrl(request, SIGN_IN_PATH), 303);
  // The review site has its own sign-in page, on its own address.
  const failed = (code: SignInError) =>
    review ? new URL(`${REVIEW_LOGIN_PATH}?error=${code}`, config?.redirectUri ?? request.url) : publicUrl(request, signInErrorPath(code));
  if (!config || !databaseConfigured()) return NextResponse.redirect(failed("not_configured"), 303);
  try {
    const ip = clientIp(request);
    const limit = await checkLimit({ key: `hca-start:${ip}:minute`, ...(ip === UNKNOWN_IP ? SHARED_PER_MINUTE : START_PER_MINUTE) });
    if (!limit.ok) {
      return NextResponse.redirect(failed("throttled"), {
        status: 303,
        headers: { ...rateLimitHeaders(limit), "Cache-Control": "no-store" },
      });
    }
    const { state, nonce, expiresAt } = await startAttempt();
    const verifier = config.pkceEnabled ? newRandom() : null;
    const security = verifier ? { nonce, codeChallenge: pkceChallenge(verifier) } : undefined;
    const response = NextResponse.redirect(buildAuthorizeUrl(config, state, security), 303);
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(NONCE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth/hackclub",
      expires: expiresAt,
    });
    if (verifier) {
      response.cookies.set(PKCE_COOKIE, verifier, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api/auth/hackclub/callback",
        expires: expiresAt,
      });
    }
    return response;
  } catch {
    console.error("hca sign-in start failed");
    return NextResponse.redirect(failed("server_error"), 303);
  }
}
