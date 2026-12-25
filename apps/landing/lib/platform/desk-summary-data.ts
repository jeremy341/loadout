// Database readers for the reviewer desk's overview page. Server only (uses the database). Every figure is a count or
// a sum over rows the platform already stores; there is no fixture here, and an empty database yields zeros, not invented numbers.
//   readDeskCounts(now?)             -> DeskCounts          builders, projects, violations in 7 days, active bans
//   readDeskGrowth(days, now?)       -> DeskGrowth          cumulative builders and projects, daily violations
import { LIVE_PROJECT } from "./project-shelf";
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
    client.project.count({ where: LIVE_PROJECT }),
    client.project.count({ where: { firstShippedAt: { gte: since(now, 7) }, ...LIVE_PROJECT } }),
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
    client.project.count({ where: { ...before, ...LIVE_PROJECT } }),
    client.project.findMany({ where: { ...inWindow, ...LIVE_PROJECT }, select }),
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
