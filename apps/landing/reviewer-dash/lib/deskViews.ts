// What the overview page shows, and where it came from. In production (without the private sample switch) each page
// reads real counts from the database or says that nothing is available; the fixture readers run only when reviewerSamplesOn() allows
// them. A result is "live" (database figures), "sample" (fixture figures that the page must label) or "unavailable" (no database, so no
// figures at all). Nothing here writes.
import { databaseConfigured } from "@/lib/platform/db";
import { readDeskCounts, readDeskGrowth } from "@/lib/platform/desk-summary-data";
import {
  getGrowthSeries,
  getStats,
  listActivityFeed,
  listViolations,
  type FeedItem,
  type ViolationRow,
} from "./db";
import { loadAudits } from "./real";
import { staffName } from "./staffName";
import { reviewerSamplesOn } from "./sample/availability";

type Loaded<T> = { source: "live" | "sample"; data: T } | { source: "unavailable" };

const UNAVAILABLE = { source: "unavailable" } as const;
// Fixtures only where the sample switch allows them; otherwise the database, or nothing when there is none.
function sourceNow(): "live" | "sample" | "unavailable" {
  if (reviewerSamplesOn()) return "sample";
  return databaseConfigured() ? "live" : "unavailable";
}

type SeriesPoint = { date: string; total: number; added: number };
export type OverviewData = {
  stats: { players: number; playersToday: number; playersWeek: number; playersMonth: number; projects: number; projectsWeek: number; violations7d: number; activeBans: number };
  growth: { players: SeriesPoint[]; projects: SeriesPoint[]; violations: SeriesPoint[] };
  recent: ViolationRow[];
  feed: FeedItem[];
};
type OverviewScope = { days: number; moderation: boolean; review: boolean };

// A correction is not a verdict, so it is not worded as one.
export function feedText(reviewer: string, verdict: string, project: string): string {
  const name = reviewer.replace(/\s*\(.*\)$/, "");
  return verdict === "hours_corrected" ? `${name} corrected the hours on ${project}` : `${name} gave ${verdict.replaceAll("_", " ")} on ${project}`;
}

async function liveFeed(limit: number): Promise<FeedItem[]> {
  const { audits } = await loadAudits();
  return audits.slice(0, limit).map((audit) => ({
    kind: "review" as const,
    text: feedText(staffName(audit.reviewer), audit.verdict, audit.project_name),
    detail: audit.note.slice(0, 140),
    // A ship that is off the desk (unshipped) has no review page to open.
    href: audit.on_desk === false ? null : `/review/${audit.project_id}`,
    when: audit.created_at,
  }));
}

async function liveOverview(scope: OverviewScope): Promise<OverviewData> {
  const [counts, growth, recent, feed] = await Promise.all([
    readDeskCounts(),
    readDeskGrowth(scope.days),
    scope.moderation ? listViolations(8) : Promise.resolve([]),
    scope.review ? liveFeed(8) : Promise.resolve([]),
  ]);
  return {
    stats: {
      players: counts.builders,
      playersToday: counts.buildersToday,
      playersWeek: counts.buildersWeek,
      playersMonth: counts.buildersMonth,
      projects: counts.projects,
      projectsWeek: counts.projectsWeek,
      violations7d: counts.violations7d,
      activeBans: counts.activeBans,
    },
    growth,
    recent,
    feed,
  };
}

async function sampleOverview(scope: OverviewScope): Promise<OverviewData> {
  const [stats, growth, recent, feed] = await Promise.all([
    getStats(),
    getGrowthSeries(scope.days),
    scope.moderation ? listViolations(8) : Promise.resolve([]),
    listActivityFeed({ mod: scope.moderation, review: scope.review, team: true, pixels: false, payouts: false, limit: 8 }),
  ]);
  return { stats, growth, recent, feed };
}

export async function loadOverview(scope: OverviewScope): Promise<Loaded<OverviewData>> {
  const source = sourceNow();
  if (source === "unavailable") return UNAVAILABLE;
  return { source, data: await (source === "live" ? liveOverview(scope) : sampleOverview(scope)) };
}
