"use client";

import type { NavModel } from "./nav";
import { RailDrawer } from "./RailDrawer";
import { RailNav } from "./RailNav";
import { useRail } from "./RailState";

// The owner's rail: docked beside the page on wide screens, and a native modal dialog (focus trapped, Escape closes, focus returns to
// the button that opened it) where the words cannot be docked: a phone, or a single review that needs the width.
export default function Sidebar({ nav, counts, countLabels = {} }: { nav: NavModel; counts: Record<string, number>; countLabels?: Record<string, string> }) {
  const rail = useRail();
  return (
    <>
      <aside id="rv-rail" className="rv-rail" data-collapsed={String(rail.collapsed)}>
        <RailNav nav={nav} collapsed={rail.collapsed} label="Reviewer site" counts={counts} countLabels={countLabels} />
      </aside>
      <RailDrawer nav={nav} counts={counts} countLabels={countLabels} open={rail.overlayOpen} onClose={rail.closeOverlay} />
    </>
  );
}
