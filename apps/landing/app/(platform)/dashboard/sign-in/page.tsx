import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConnectionPlaceholder } from "@/app/_components/platform/ConnectionPlaceholder";
import { SignInFrame } from "@/app/_components/platform/SignInFrame";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input } from "@/components/ui/Field";
import { Tabs } from "@/components/ui/Tabs";
import "@/components/ui/button.css";
import { databaseConfigured } from "@/lib/platform/db";
import { hcaConfig, isSignInError, SIGN_IN_ERROR_MESSAGES, SIGN_IN_PATH } from "@/lib/platform/hca";
import { hasPlatformUnlock } from "@/lib/platform/platform-gate";
import { readViewer } from "@/lib/platform/session";
import { sponsorLoginEnabled } from "@/lib/platform/sponsor-login";

export const metadata: Metadata = {
  title: "Sign in - LOADOUT",
  robots: { index: false, follow: false },
};

// Public: this route sits outside the shell, so it never needs a signed-in builder.
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string | string[]; tab?: string | string[] }> }) {
  const configured = hcaConfig() !== null && databaseConfigured();
  const { error, tab: tabParam } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  const message = isSignInError(code) ? SIGN_IN_ERROR_MESSAGES[code] : null;
  const unlocked = await hasPlatformUnlock();
  // With the app set up, someone already signed in has no reason to be here. Check the gate first: sending a signed-in but
  // locked visitor to /dashboard would send them straight back here through the proxy, and they would never see the form.
  if (unlocked && configured && !message && databaseConfigured() && (await readViewer())) redirect("/dashboard");
  // A wrong password is announced next to the field it belongs to; every other error sits above the sign-in action.
  const gateError = !unlocked && code === "gate_failed";
  // The placeholder below already says the app is not set up, so the same sentence is not repeated as an alert.
  const sponsorOn = sponsorLoginEnabled();
  const sponsorTab = sponsorOn && (Array.isArray(tabParam) ? tabParam[0] : tabParam) === "sponsor";
  const sponsorError = sponsorTab && code === "sponsor_failed";
  const showAlert = message !== null && !gateError && !sponsorError && !(code === "not_configured" && !configured);

  return (
    <SignInFrame>
      {sponsorOn ? (
        <Tabs
          className="pf-signin-tabs"
          label="Sign in as"
          items={[
            { key: "participant", label: "Participant", href: SIGN_IN_PATH },
            { key: "sponsor", label: "Sponsor", href: `${SIGN_IN_PATH}?tab=sponsor` },
          ]}
          value={sponsorTab ? "sponsor" : "participant"}
        />
      ) : null}
      {sponsorTab ? (
        <>
          <h1 className="pf-z-title">Sponsor login</h1>
          <p className="pf-lead">Look around and try things out. No Hack Club account needed. Whatever you make is deleted after 20 minutes.</p>
          {showAlert ? <Callout tone="error" live>{message}</Callout> : null}
          <form method="post" action="/api/auth/sponsor" className="pf-form pf-gate-form">
            <Field id="sponsor-password" label="Sponsor password" error={sponsorError ? message : null}>
              <Input name="password" type="password" required autoComplete="off" />
            </Field>
            <Button type="submit" variant="primary" size="lg">Continue as sponsor</Button>
          </form>
        </>
      ) : (
        <>
          <h1 className="pf-z-title">Sign in</h1>
          <p className="pf-lead">The participant platform uses your Hack Club account.</p>
          {showAlert ? <Callout tone="error" live>{message}</Callout> : null}
          {!unlocked ? (
            <form method="post" action="/api/auth/platform-gate" className="pf-form pf-gate-form">
              <Field id="platform-password" label="Access password" error={gateError ? message : null}>
                <Input name="password" type="password" required autoComplete="off" />
              </Field>
              <Button type="submit" variant="primary" size="lg">Continue</Button>
            </form>
          ) : configured ? (
            // A plain link on purpose: the start route redirects to Hack Club Auth, so it must not be a client navigation.
            <a className="ui-btn" data-variant="primary" data-size="lg" href="/api/auth/hackclub/start">
              Sign in with Hack Club Auth
            </a>
          ) : (
            <ConnectionPlaceholder
              name="Sign in with Hack Club Auth"
              status="Not configured"
              reason="Sign-in is not configured on this server yet."
            >
              <Button variant="primary" size="lg" disabled>
                Sign in with Hack Club Auth
              </Button>
            </ConnectionPlaceholder>
          )}
        </>
      )}
    </SignInFrame>
  );
}
