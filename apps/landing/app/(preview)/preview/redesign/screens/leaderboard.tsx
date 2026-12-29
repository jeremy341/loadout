import { LeaderboardView } from "@/app/_components/platform/community/LeaderboardView";
import { rankRows } from "@/lib/platform/community";
import { PreviewShell } from "./shell";

const ROWS = rankRows([
  { handle: "juniper", hours: 14 },
  { handle: "moss", hours: 11.5 },
  { handle: "drillbit", hours: 9 },
  { handle: "pika-pike", hours: 9 },
  { handle: "fernwire", hours: 6 },
  { handle: "tinwren", hours: 4.5 },
  { handle: "solderbee", hours: 2 },
]);

export default function LeaderboardScreen() {
  return (
    <PreviewShell current="/dashboard/community">
      <LeaderboardView range="week" asOf="2026-12-27" rows={ROWS} you="drillbit" />
    </PreviewShell>
  );
}
