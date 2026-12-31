import { ProfileLayout } from "@/app/_components/platform/ProfileLayout";
import type { ProfileProjectRow, ToolUsedRow } from "@/lib/platform/profile-data";
import type { ProfileTab } from "@/lib/platform/profile-view";
import { trackProgress } from "@/lib/platform/progress";
import { PreviewShell } from "./shell";

const row = (id: string, title: string, track: string, status: string, approvedMinutes: number, description: string, pinned = false): ProfileProjectRow => ({
  id, title, track, status, approvedMinutes, description, pinned, repoUrl: null, demoUrl: null, createdAt: new Date("2026-12-01T10:00:00Z"), usedBy: 0,
});

const ROWS: ProfileProjectRow[] = [
  row("shaftfs", "shaftfs", "Systems", "approved", 1710, "A small file system in Rust that stores each file as layers, so an old version is one step up.", true),
  row("drill-bot", "Drill Bot", "Hardware", "logging", 600, "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor."),
  row("lamp-cli", "Lamp CLI", "Tools", "in-review", 0, "Turn the desk lamp on, dim it and set a timer from the terminal."),
  row("tiny-gpu", "tiny-gpu", "Compute", "logging", 0, "Draws flat triangles on an FPGA, one scan line at a time."),
];

const TOOLS: ToolUsedRow[] = [
  { id: "use-1", note: "Reads the pin layout from one file, so the board and the firmware agree.", project: { id: "drill-bot", title: "Drill Bot" }, tool: { id: "pinmap", title: "pinmap", track: "Tools", ownerHandle: "juniper" } },
  { id: "use-2", note: "Checks every write against the log before the layer is closed.", project: { id: "shaftfs", title: "shaftfs" }, tool: { id: "logcheck", title: "logcheck", track: "Tools", ownerHandle: "moss" } },
];

// Hours by day for the heatmap, up to 28 December.
const NOW = new Date("2026-12-28T12:00:00Z");
const TOTALS: Record<string, number> = {
  "2026-10-14": 2, "2026-10-17": 3.5, "2026-10-18": 5, "2026-10-24": 4, "2026-10-25": 1, "2026-10-31": 2.5, "2026-11-01": 3, "2026-11-04": 1, "2026-11-07": 4.5, "2026-11-08": 6,
  "2026-11-14": 2, "2026-11-21": 3, "2026-11-22": 3.5, "2026-11-28": 1.5, "2026-12-01": 2, "2026-12-03": 3, "2026-12-05": 2, "2026-12-08": 3, "2026-12-11": 2.5, "2026-12-26": 1, "2026-12-27": 2, "2026-12-28": 1.5,
};

function ProfilePreview({ tab }: Readonly<{ tab: ProfileTab }>) {
  return (
    <PreviewShell current="/dashboard/profile">
      <ProfileLayout
        person={{ handle: "drillbit", bio: "I build small machines and the software that keeps them level." }}
        own
        tab={tab}
        balance={{ confirmed: 385, pending: 90, available: 385, shown: 385 }}
        counts={{ followers: 12, following: 7 }}
        rows={ROWS}
        progress={trackProgress(ROWS)}
        activity={{ totals: TOTALS, now: NOW }}
        tools={TOOLS}
      />
    </PreviewShell>
  );
}

export default function ProfileOverviewScreen() {
  return <ProfilePreview tab="overview" />;
}

export function ProfileActivityScreen() {
  return <ProfilePreview tab="activity" />;
}

export function ProfileToolbeltScreen() {
  return <ProfilePreview tab="toolbelt" />;
}
