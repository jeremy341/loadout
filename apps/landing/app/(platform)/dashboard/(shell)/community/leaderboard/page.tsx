import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/Tabs";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { LeaderTable } from "@/app/_components/platform/community/LeaderTable";
import { LEADERBOARD_RANGE_LABELS, LEADERBOARD_RANGES, leaderboardHref, parseLeaderboardRange } from "@/lib/platform/community";
import { leaderboard } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Leaderboard - LOADOUT" };

// Builders ranked by approved hours, this week or all time, from the same nightly snapshot the public stats endpoint
// serves. Only builders who turned statsVisible on appear; a builder who turns it off disappears at once, even before the
// next snapshot. Equal hours share a rank. No Ore is shown for anyone, and depth is one metre for each approved hour.
export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const range = parseLeaderboardRange((await searchParams).range);
  const board = await leaderboard(range, viewer.id);
  const caption = `${LEADERBOARD_RANGE_LABELS[range]}, by approved hours`;

  return (
    <>
      <CommunityHead title="Leaderboard">Ranked by approved hours. Equal hours share a rank. Depth is 1 m per hour.</CommunityHead>

      <div className="cm-tool">
        <span className="cm-tool-label pf-z-label">Range</span>
        <SegmentedControl
          label="Choose a range"
          value={range}
          items={LEADERBOARD_RANGES.map((value) => ({ key: value, label: LEADERBOARD_RANGE_LABELS[value], href: leaderboardHref(value) }))}
        />
      </div>

      {board.rows.length === 0 ? (
        <EmptyState className="pf-paper">
          No builder has approved hours here yet. A builder also chooses whether their hours are shown on the{" "}
          <Link href="/dashboard/settings">Settings</Link> page.
        </EmptyState>
      ) : (
        <>
          <LeaderTable rows={board.rows} range={range} caption={caption} />
          <p className="cm-note">
            As of {board.asOf ? `the snapshot for ${board.asOf}` : "the first snapshot"}. Only builders who turned stats on in Settings appear.
          </p>
        </>
      )}
    </>
  );
}
