import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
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
import "./review-login.css";

export const metadata: Metadata = { title: "Log in - LOADOUT Dashboard", robots: { index: false, follow: false } };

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
          <Card className="rl-card w-full max-w-sm">
            <div className="flex flex-col items-center gap-6 text-center">
              <Image src="/icon.svg" alt="" width={56} height={56} unoptimized />
              <div>
                <h1 className="rl-title">LOADOUT Dashboard</h1>
                <p className="hc-caption mt-2 text-sm">Review, orders and program tools for the staff team.</p>
              </div>
              {isSignInError(code) ? <p className="rl-note text-sm" role="alert">{SIGN_IN_ERROR_MESSAGES[code]}</p> : null}
              {ready ? (
                // A plain link on purpose: the start route redirects to Hack Club Auth, so it must not be a client navigation.
                <a className={`${buttonClass("primary")} rl-button`} href="/api/auth/hackclub/start">
                  Sign in with Hack Club Auth
                </a>
              ) : (
                <p className="rl-note text-sm" role="status">Sign-in for the dashboard is not set up on this server yet.</p>
              )}
              <p className="hc-caption text-xs">Staff only. Ask an owner if you need access.</p>
            </div>
          </Card>
        </main>
      </div>
    </div>
  );
}
