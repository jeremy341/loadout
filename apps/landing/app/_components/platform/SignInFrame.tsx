import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/app/_components/home/Logo";
import { PlatformBackdrop } from "@/components/shell/PlatformBackdrop";
import "./signin.css";

// The sign-in frame: only the LOADOUT background and one centred paper sheet, like a gate pass. No topbar, no sidebar and no
// accessibility tab on this screen. The L mark and wordmark head the sheet, so the page reads as a gate rather than an app screen.
export function SignInFrame({ children }: { children: ReactNode }) {
  return (
    <div className="pf pf-signin">
      <PlatformBackdrop sidebar={false} />
      <a className="pf-skip" href="#platform-main">Skip to content</a>
      <main id="platform-main" className="pf-signin-main" tabIndex={-1}>
        <div className="pf-signin-card pf-paper">
          <p className="pf-signin-brand">
            <Logo />
          </p>
          {children}
        </div>
        <p className="pf-signin-foot">
          <Link href="/">← Back to homepage</Link>
          <Link href="/docs/start">Read the docs</Link>
        </p>
      </main>
    </div>
  );
}
