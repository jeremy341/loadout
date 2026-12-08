// Database readers for the reviewer desk's overview, stats and fulfiller pages. Server only (uses the database). Every figure is a count or
// a sum over rows the platform already stores; there is no fixture here, and an empty database yields zeros, not invented numbers.
//   readDeskCounts(now?)             -> DeskCounts          builders, projects, violations in 7 days, active bans
//   readDeskGrowth(days, now?)       -> DeskGrowth          cumulative builders and projects, daily violations
//   readPublicTotals()               -> PublicTotals        approved projects, approved hours, Ore from approved hours, reviews
//   readShipsSeries(days, now?)      -> DailyPoint[]        projects first shipped per day
//   readApprovedGallery(limit)       -> ApprovedProject[]   latest approved projects
//   readFulfillerCommitments(id)     -> FulfillerOrder[]    the orders a fulfiller took, newest first
import { db } from "./db";
import { dailySeries, seriesStart, type DailyPoint } from "./desk-summary";

const DAY_MS = 86_400_000;
const since = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);
const startOfDay = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

type DeskCounts = {
  builders: number;
  buildersToday: number;
  buildersWeek: number;
  buildersMonth: number;
  projects: number;
  projectsWeek: number;
  violations7d: number;
  activeBans: number;
};

export async function readDeskCounts(now: Date = new Date()): Promise<DeskCounts> {
  const client = db();
  const joined = (from: Date) => client.person.count({ where: { createdAt: { gte: from } } });
  const [builders, buildersToday, buildersWeek, buildersMonth, projects, projectsWeek, violations7d, activeBans] = await Promise.all([
    client.person.count(),
    joined(startOfDay(now)),
    joined(since(now, 7)),
    joined(since(now, 30)),
    client.project.count(),
    client.project.count({ where: { firstShippedAt: { gte: since(now, 7) } } }),
    client.violation.count({ where: { createdAt: { gte: since(now, 7) } } }),
    client.ban.count({ where: { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
  ]);
  return { builders, buildersToday, buildersWeek, buildersMonth, projects, projectsWeek, violations7d, activeBans };
}

type DeskGrowth = { players: DailyPoint[]; projects: DailyPoint[]; violations: DailyPoint[] };

export async function readDeskGrowth(days: number, now: Date = new Date()): Promise<DeskGrowth> {
  const client = db();
  const from = seriesStart(days, now);
  const inWindow = { createdAt: { gte: from } };
  const before = { createdAt: { lt: from } };
  const select = { createdAt: true } as const;
  const [peopleBefore, people, projectsBefore, projects, violations] = await Promise.all([
    client.person.count({ where: before }),
    client.person.findMany({ where: inWindow, select }),
    client.project.count({ where: before }),
    client.project.findMany({ where: inWindow, select }),
    client.violation.findMany({ where: inWindow, select }),
  ]);
  const series = (rows: { createdAt: Date }[], earlier: number) => dailySeries({ before: earlier, dates: rows.map((row) => row.createdAt), days, now });
  return {
    players: series(people, peopleBefore),
    projects: series(projects, projectsBefore),
    // Violations are charted per day, so nothing carries over from before the window.
    violations: series(violations, 0),
  };
}

type PublicTotals = { builders: number; approvedProjects: number; inReview: number; approvedHours: number; oreEarned: number; reviews: number };

const IN_REVIEW = ["submitted", "in-review", "second-pass"];

export async function readPublicTotals(): Promise<PublicTotals> {
  const client = db();
  const [builders, approvedProjects, inReview, minutes, ore, reviews] = await Promise.all([
    client.person.count(),
    client.project.count({ where: { status: "approved" } }),
    client.project.count({ where: { status: { in: IN_REVIEW } } }),
    client.project.aggregate({ _sum: { approvedMinutes: true } }),
    client.ledgerEntry.aggregate({ where: { kind: "approved_hours", status: "confirmed" }, _sum: { amountOre: true } }),
    client.auditEvent.count({ where: { targetType: "project", action: "review.verdict" } }),
  ]);
  return {
    builders,
    approvedProjects,
    inReview,
    approvedHours: Math.round(((minutes._sum.approvedMinutes ?? 0) / 60) * 10) / 10,
    oreEarned: ore._sum.amountOre ?? 0,
    reviews,
  };
}

export async function readShipsSeries(days: number, now: Date = new Date()): Promise<DailyPoint[]> {
  const from = seriesStart(days, now);
  const [before, rows] = await Promise.all([
    db().project.count({ where: { firstShippedAt: { lt: from } } }),
    db().project.findMany({ where: { firstShippedAt: { gte: from } }, select: { firstShippedAt: true } }),
  ]);
  return dailySeries({ before, dates: rows.flatMap((row) => (row.firstShippedAt ? [row.firstShippedAt] : [])), days, now });
}

type ApprovedProject = { id: number; name: string; description: string; approvedHours: number | null; owner: string };

export async function readApprovedGallery(limit: number): Promise<ApprovedProject[]> {
  const rows = await db().project.findMany({
    where: { status: "approved" },
    orderBy: [{ statusChangedAt: { sort: "desc", nulls: "last" } }, { seq: "desc" }],
    take: limit,
    select: { seq: true, title: true, description: true, approvedMinutes: true, owner: { select: { displayName: true } } },
  });
  return rows.map((row) => ({
    id: row.seq,
    name: row.title,
    description: row.description ?? "",
    approvedHours: row.approvedMinutes > 0 ? Math.round((row.approvedMinutes / 60) * 10) / 10 : null,
    owner: row.owner.displayName,
  }));
}

type FulfillerOrder = {
  commitmentId: string;
  orderNumber: string;
  orderStatus: string;
  buyerId: string;
  buyerName: string;
  items: string;
  quantity: number;
  tracking: string;
  committedAt: Date;
  doneAt: Date | null;
  shippedAt: Date | null;
};

export async function readFulfillerCommitments(personId: string): Promise<FulfillerOrder[]> {
  const rows = await db().fulfillmentCommitment.findMany({
    where: { fulfillerId: personId },
    orderBy: { committedAt: "desc" },
    select: {
      id: true,
      committedAt: true,
      doneAt: true,
      order: {
        select: {
          number: true,
          status: true,
          trackingNumber: true,
          person: { select: { id: true, displayName: true } },
          lines: { select: { quantity: true, item: { select: { name: true } } } },
          events: { where: { status: "shipped" }, orderBy: { at: "asc" }, take: 1, select: { at: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    commitmentId: row.id,
    orderNumber: row.order.number,
    orderStatus: row.order.status,
    buyerId: row.order.person.id,
    buyerName: row.order.person.displayName,
    items: row.order.lines.map((line) => line.item.name).join(", "),
    quantity: row.order.lines.length === 1 ? row.order.lines[0].quantity : 1,
    tracking: row.order.trackingNumber ?? "",
    committedAt: row.committedAt,
    doneAt: row.doneAt,
    shippedAt: row.order.events[0]?.at ?? null,
  }));
}
