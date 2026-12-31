import type { Metadata } from "next";
import { LeaderboardView } from "@/app/_components/platform/community/LeaderboardView";
import { parseLeaderboardRange } from "@/lib/platform/community";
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

  return <LeaderboardView range={range} asOf={board.asOf} rows={board.rows} you={board.you} />;
}
