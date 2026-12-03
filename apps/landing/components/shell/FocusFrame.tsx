import type { ReactNode } from "react";
import { AccessibilityButton } from "@/app/_components/Accessibility";
import { PlatformBackdrop } from "./PlatformBackdrop";
import "@/app/_components/platform/minimal.css";
import "@/app/_components/platform/focus.css";

// A focused task page for a signed-in builder, such as the project wizard (brief .ulpi/design/wizard-focus-layout.md): the
// LOADOUT grid, film grain and koi, and one centred column. No sidebar and no topbar (the koi pond is drawn without the sidebar panel). A Display button in a short row
// above the column opens the accessibility dialog; there is no fixed edge tab and no gutter reserved for one. minimal.css is imported here too, because it holds the wizard's card and bar styles and the shell,
// which used to load it, is not part of this route. focus.css comes after it so its layout rules win.
export function FocusFrame({ children }: { children: ReactNode }) {
  return (
    <div className="pf pf-focus">
      <PlatformBackdrop sidebar={false} />
      <a className="pf-skip" href="#platform-main">Skip to content</a>
      <main id="platform-main" className="pf-focus-main" tabIndex={-1}>
        <div className="pf-focus-tools"><AccessibilityButton className="pf-btn" /></div>
        <div className="pf-focus-card">{children}</div>
      </main>
    </div>
  );
}
