import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { databaseConfigured } from "@/lib/platform/db";
import { isSignInError, reviewHcaConfig, SIGN_IN_ERROR_MESSAGES } from "@/lib/platform/hca";
import { hasPlatformUnlock } from "@/lib/platform/platform-gate";
import { isReviewHost } from "@/lib/reviewer/host";
import { getAccess } from "@/reviewer-dash/lib/guard";
import { buttonClass, Card } from "@/reviewer-dash/app/_ui/ui";
import "@/reviewer-dash/app/_ui/admin.css";
import "@/reviewer-dash/app/_ui/tokens.css";
import "@/reviewer-dash/app/reviewer-root.css";

export const metadata: Metadata = { title: "Log in - LOADOUT Review", robots: { index: false, follow: false } };

// The review site's own sign-in, as Pixl's dashboard has. Served at /login on the review host only (proxy.ts).
export default async function ReviewLoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!isReviewHost((await headers()).get("host"))) notFound();
  if (databaseConfigured() && (await hasPlatformUnlock()) && (await getAccess())) redirect("/");
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  const ready = reviewHcaConfig() !== null;

  return (
    <div className="reviewer-root">
      <div className="admin-shell">
        <main id="main" className="flex min-h-screen items-center justify-center p-6">
          <Card className="w-full max-w-sm">
            <div className="flex flex-col items-center gap-4 text-center">
              <h1 className="hc-title">LOADOUT Review</h1>
              <p className="hc-caption text-sm">Staff only. Sign in with your Hack Club account.</p>
              {isSignInError(code) ? <p className="hc-caption text-sm" role="alert">{SIGN_IN_ERROR_MESSAGES[code]}</p> : null}
              {ready ? (
                // A plain link on purpose: the start route redirects to Hack Club Auth, so it must not be a client navigation.
                <a className={`${buttonClass("primary")} w-full justify-center`} href="/api/auth/hackclub/start">
                  Sign in with Hack Club Auth
                </a>
              ) : (
                <p className="hc-caption text-sm" role="status">Sign-in for the review site is not set up on this server yet.</p>
              )}
            </div>
          </Card>
        </main>
      </div>
    </div>
  );
}
