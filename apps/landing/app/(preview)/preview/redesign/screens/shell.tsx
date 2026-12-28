import type { ReactNode } from "react";
import { CoreBox } from "@/app/_components/platform/CoreBox";
import { PlatformShell } from "@/components/shell/PlatformShell";

// The signed-in shell with made-up numbers. `current` names the sidebar link, because the preview address is not a platform one.
export function PreviewShell({ current, children }: Readonly<{ current: string; children: ReactNode }>) {
  return (
    <PlatformShell ore={385} orePending={90} handle="drillbit" current={current} core={<CoreBox core={{ metres: 38, layers: [{ track: "Systems", metres: 28, minutes: 1710 }, { track: "Hardware", metres: 10, minutes: 600 }], waitingHours: 9 }} />}>
      {children}
    </PlatformShell>
  );
}
