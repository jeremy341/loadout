import type { ReactNode } from "react";
import { oreChipTitle } from "@/lib/platform/ledger-view";
import { PlatformBackdrop } from "./PlatformBackdrop";
import { PlatformFrame } from "@/app/_components/platform/PlatformFrame";
import { PlatformSidebar } from "./PlatformSidebar";
import "@/app/_components/platform/ledger.css";
import "@/app/_components/platform/shell.css";
import "@/app/_components/platform/minimal.css";

// `ore` is the confirmed balance and `orePending` the Ore still waiting for review, both from the Ore ledger.
// `docsSide` replaces the participant links in the sidebar (the documentation pages pass their own section list).
// `core` is the builder's depth under the links (CoreBox).
// `current` names the link to mark as current by its address; without it the page's own address decides.
export function PlatformShell({ children, ore, orePending, handle, avatar = null, docsSide, core, current }: { children: ReactNode; ore: number; orePending: number; handle: string | null; avatar?: string | null; docsSide?: ReactNode; core?: ReactNode; current?: string }) {
  return (
    <div className={docsSide ? "pf" : "pf pf-workbench"}>
      <PlatformBackdrop />
      <a className="pf-skip" href="#platform-main">Skip to content</a>
      <PlatformFrame side={<PlatformSidebar ore={ore} oreTitle={oreChipTitle(orePending)} handle={handle} avatar={avatar} docs={docsSide} core={core} current={current} />}>{children}</PlatformFrame>
    </div>
  );
}
