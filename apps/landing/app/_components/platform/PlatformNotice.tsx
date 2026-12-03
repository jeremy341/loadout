import Link from "next/link";
import type { ReactNode } from "react";
import { AccessibilityButton } from "../Accessibility";
import { PlatformBackdrop } from "@/components/shell/PlatformBackdrop";

// The frame for pages that have no sidebar: sign-in and the notices. Same grid, grain, depth layer and header as the shell.
// `display` adds the Display button to the header (it opens the accessibility dialog); the visitor Review Queue passes its own fixed
// tab through headerActions instead.
export function PlatformPlain({ children, headerActions, display = false }: { children: ReactNode; headerActions?: ReactNode; display?: boolean }) {
  return (
    <div className="pf">
      <PlatformBackdrop />
      <a className="pf-skip" href="#platform-main">Skip to content</a>
      <div className="pf-plain">
        <header className="pf-top">
          <Link className="pf-brand" href="/"><span className="lg-text">LOADOUT</span></Link>
          {headerActions}
          {display ? <div className="pf-top-end"><AccessibilityButton className="pf-btn" /></div> : null}
        </header>
        <main id="platform-main" className="pf-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

// A plain page used when the platform cannot serve a request in this environment.
export function PlatformNotice({ title, children }: { title: string; children: string }) {
  return (
    <PlatformPlain display>
      <h1>{title}</h1>
      <p className="pf-lead">{children}</p>
    </PlatformPlain>
  );
}
