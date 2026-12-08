// What the overview, stats and fulfiller pages show, and where it came from. In production (without the private sample switch) each page
// reads real counts from the database or says that nothing is available; the fixture readers run only when reviewerSamplesOn() allows
// them. A result is "live" (database figures), "sample" (fixture figures that the page must label) or "unavailable" (no database, so no
// figures at all). Nothing here writes.
import { databaseConfigured } from "@/lib/platform/db";
import { foldFulfillerWork, stageOfOrder } from "@/lib/platform/desk-summary";
import {
  readApprovedGallery,
  readDeskCounts,
  readDeskGrowth,
  readFulfillerCommitments,
  readPublicTotals,
  readShipsSeries,
} from "@/lib/platform/desk-summary-data";
import {
  getGrowthSeries,
  getStats,
  listActivityFeed,
  displayNamesBySlackId,
  fulfillerStatsBySlackId,
  listOrdersForFulfiller,
  listViolations,
  publicGallery,
  publicStats,
  type FeedItem,
  type ViolationRow,
} from "./db";
import { loadAudits } from "./real";
import { reviewerSamplesOn } from "./sample/availability";
import { readTeamRoleTarget } from "./sample/people-data";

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

async function liveFeed(limit: number): Promise<FeedItem[]> {
  const { audits } = await loadAudits();
  return audits.slice(0, limit).map((audit) => ({
    kind: "review" as const,
    text: `${audit.reviewer.replace(/\s*\(.*\)$/, "")} gave ${audit.verdict.replaceAll("_", " ")} on ${audit.project_name}`,
    detail: audit.note.slice(0, 140),
    href: `/review/${audit.project_id}`,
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

export type StatsPageData = {
  stats: Awaited<ReturnType<typeof publicStats>>;
  gallery: Awaited<ReturnType<typeof publicGallery>>;
};

async function liveStats(days: number): Promise<StatsPageData> {
  const [totals, shipsSeries, gallery] = await Promise.all([readPublicTotals(), readShipsSeries(days), readApprovedGallery(12)]);
  return {
    stats: {
      builders: totals.builders,
      approvedProjects: totals.approvedProjects,
      inReview: totals.inReview,
      totalHours: totals.approvedHours,
      oreEarned: totals.oreEarned,
      reviews: totals.reviews,
      shipsSeries,
    },
    gallery: gallery.map((project) => ({
      id: project.id,
      name: project.name,
      description: project.description,
      image_url: "",
      demo_url: "",
      approved_hours: project.approvedHours,
      owner: project.owner,
    })),
  };
}

export async function loadStats(days: number): Promise<Loaded<StatsPageData>> {
  const source = sourceNow();
  if (source === "unavailable") return UNAVAILABLE;
  if (source === "live") return { source, data: await liveStats(days) };
  const [stats, gallery] = await Promise.all([publicStats(days), publicGallery(12)]);
  return { source, data: { stats, gallery } };
}

type FulfillerHistoryRow = {
  id: string | number;
  user_id: string;
  item_name: string;
  quantity: number;
  status: "pending" | "claimed" | "ordered" | "credited" | "shipped" | "done" | "cancelled";
  tracking: string;
  claimed_at: string | null;
  shipped_at: string | null;
  player_name: string;
};
export type FulfillerView = {
  name: string;
  stats: { claimed: number; shipped: number; done: number; inQueue: number; avgShipSeconds: number; lastActivity: string | null };
  orders: FulfillerHistoryRow[];
};

const EMPTY_WORK = { claimed: 0, shipped: 0, done: 0, inQueue: 0, avgShipSeconds: 0, lastActivity: null };

async function sampleFulfiller(slackId: string, limit: number): Promise<FulfillerView> {
  const [stats, orders, names] = await Promise.all([fulfillerStatsBySlackId(), listOrdersForFulfiller(slackId, limit), displayNamesBySlackId([slackId])]);
  return { name: names.get(slackId) || slackId, stats: stats.get(slackId) ?? EMPTY_WORK, orders };
}

// The fulfiller's real work: every figure is counted from the orders they committed to. A person who is no longer a fulfiller gives null.
async function liveFulfiller(slackId: string, limit: number): Promise<FulfillerView | null> {
  const target = await readTeamRoleTarget(slackId);
  if (!target?.permissions.includes("fulfiller")) return null;
  const rows = await readFulfillerCommitments(target.id);
  const work = foldFulfillerWork(rows);
  return {
    name: target.displayName || slackId,
    stats: { ...work, done: work.delivered, lastActivity: work.lastActivity?.toISOString() ?? null },
    orders: rows.slice(0, limit).map((row) => ({
      id: row.commitmentId,
      user_id: row.buyerId,
      item_name: row.items,
      quantity: row.quantity,
      status: stageOfOrder(row.orderStatus),
      tracking: row.tracking,
      claimed_at: row.committedAt.toISOString(),
      shipped_at: row.shippedAt?.toISOString() ?? null,
      player_name: row.buyerName,
    })),
  };
}

// null: the person is not a fulfiller, so the page is a 404.
export async function loadFulfiller(slackId: string, limit: number): Promise<Loaded<FulfillerView> | null> {
  const source = sourceNow();
  if (source === "unavailable") return UNAVAILABLE;
  if (source === "sample") return { source, data: await sampleFulfiller(slackId, limit) };
  const data = await liveFulfiller(slackId, limit);
  return data ? { source, data } : null;
}
