// Database readers for the reviewer desk's overview page. Server only (uses the database). Every figure is a count or
// a sum over rows the platform already stores; there is no fixture here, and an empty database yields zeros, not invented numbers.
//   readDeskCounts(now?)             -> DeskCounts          builders, projects, violations in 7 days, active bans
//   readDeskGrowth(days, now?)       -> DeskGrowth          cumulative builders and projects, daily violations
import { DESK_LISTED_WHERE } from "./review-data";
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
  const [builders, buildersToday, buildersWeek, buildersMonth, projects, projectsWeek, violations7d, banned] = await Promise.all([
    client.person.count(),
    joined(startOfDay(now)),
    joined(since(now, 7)),
    joined(since(now, 30)),
    // The same projects the Projects page lists, so the figure and the page it links to agree.
    client.project.count({ where: DESK_LISTED_WHERE }),
    client.project.count({ where: { firstShippedAt: { gte: since(now, 7) }, ...DESK_LISTED_WHERE } }),
    client.violation.count({ where: { createdAt: { gte: since(now, 7) } } }),
    // One row per person: a builder with two active bans is one banned builder.
    client.ban.findMany({ where: { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, distinct: ["personId"], select: { personId: true } }),
  ]);
  return { builders, buildersToday, buildersWeek, buildersMonth, projects, projectsWeek, violations7d, activeBans: banned.length };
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
    client.project.count({ where: { ...before, ...DESK_LISTED_WHERE } }),
    client.project.findMany({ where: { ...inWindow, ...DESK_LISTED_WHERE }, select }),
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
