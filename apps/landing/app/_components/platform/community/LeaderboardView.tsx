import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs } from "@/components/ui/Tabs";
import { COMMUNITY_HOME, LEADERBOARD_RANGE_LABELS, LEADERBOARD_RANGES, leaderboardHref, type LeaderboardRange, type LeaderRow } from "@/lib/platform/community";
import { CommunityHead } from "./CommunityHead";
import { LeaderTable } from "./LeaderTable";

// The leaderboard as plain props: the page reads the nightly snapshot, this draws it. The range and the snapshot's day share the line
// over the table.
export function LeaderboardView({ range, asOf, rows, you = null }: Readonly<{ range: LeaderboardRange; asOf: string | null; rows: LeaderRow[]; you?: string | null }>) {
  return (
    <>
      <CommunityHead title="Leaderboard" path={`${COMMUNITY_HOME}/leaderboard`}>Ranked by approved hours. Equal hours share a rank. Depth is 1 m per hour.</CommunityHead>

      <div className="cm-tool">
        <Tabs
          className="pf-filter-tabs"
          label="Choose a range"
          value={range}
          items={LEADERBOARD_RANGES.map((value) => ({ key: value, label: LEADERBOARD_RANGE_LABELS[value], href: leaderboardHref(value) }))}
        />
        {rows.length > 0 ? (
          <p className="cm-note">As of {asOf ? `the snapshot for ${asOf}` : "the first snapshot"}. Only builders who turned stats on in Settings appear.</p>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState className="pf-empty-wide">
          No builder has approved hours here yet. A builder also chooses whether their hours are shown on the{" "}
          <Link href="/dashboard/settings">Settings</Link> page.
        </EmptyState>
      ) : (
        <LeaderTable rows={rows} range={range} you={you} caption={`${LEADERBOARD_RANGE_LABELS[range]}, by approved hours`} />
      )}
    </>
  );
}
