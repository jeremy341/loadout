// The Tracks & shop tab of Program stats: figures per track and what is ordered. Aggregate only. No builder is named, and a group of
// fewer than MIN_GROUP builders is hidden or merged, so no row points at one person. Server only; the page is owner-gated.
//
// Definitions, for the same window as program-stats.ts:
//   created, ships   projects created, and projects whose latest ship is, in the window
//   approved         of those ships, the ones approved now; hours are their approved hours (every cycle of the project)
//   approval rate    approved out of those with a decision (approved, needs changes or banned)
//   active builders  people who wrote a journal entry on a project of the track, or own one shipped, in the window
import { db } from "./db";
import { change, MIN_GROUP, turnaround, windowStart, type StatWindow } from "./program-stats";
import { TRACKS, type Track } from "./progress";

export { MIN_GROUP };
export const OTHER = `Other (under ${MIN_GROUP} builders each)`;
const UNKNOWN = "Not recorded";
const DECIDED = ["approved", "needs-changes", "banned"];
const TOP = 6;
const TOP_PER_TRACK = 3;
const DAY_MS = 86_400_000;

type TrackProject = { ownerId: string; track: string | null; status: string; createdAt: Date; submittedAt: Date | null; firstPassAt: Date | null; approvedMinutes: number };
type Entry = { authorId: string; track: string | null; createdAt: Date };

export type TrackFigures = {
  created: number;
  ships: number;
  approved: number;
  approvalRate: number | null;
  approvedHours: number;
  builders: number;
  medianHours: number | null;
};

// One track in one window. `people` is everyone any of its figures comes from, and decides whether they may be shown.
function figures(track: Track, projects: readonly TrackProject[], entries: readonly Entry[], from: Date, to: Date): { people: number; values: TrackFigures } {
  const inWindow = (date: Date | null) => date !== null && date >= from && date < to;
  const mine = projects.filter((p) => p.track === track);
  const created = mine.filter((p) => inWindow(p.createdAt));
  const ships = mine.filter((p) => inWindow(p.submittedAt));
  const approved = ships.filter((p) => p.status === "approved");
  const decided = ships.filter((p) => DECIDED.includes(p.status)).length;
  const builders = new Set([...entries.filter((e) => e.track === track && inWindow(e.createdAt)).map((e) => e.authorId), ...ships.map((p) => p.ownerId)]);
  return {
    people: new Set([...builders, ...created.map((p) => p.ownerId)]).size,
    values: {
      created: created.length,
      ships: ships.length,
      approved: approved.length,
      approvalRate: decided ? Math.round((approved.length / decided) * 100) : null,
      approvedHours: Math.round((approved.reduce((sum, p) => sum + p.approvedMinutes, 0) / 60) * 10) / 10,
      builders: builders.size,
      medianHours: turnaround(ships).medianHours,
    },
  };
}

/** Each track's figures and their change. null figures: fewer than MIN_GROUP builders (but some). Empty tracks show zeros. */
export function trackRows(projects: readonly TrackProject[], entries: readonly Entry[], before: Date, since: Date, end: Date) {
  return TRACKS.map((track) => {
    const now = figures(track, projects, entries, since, end);
    if (now.people > 0 && now.people < MIN_GROUP) return { track, values: null, changes: null };
    const then = figures(track, projects, entries, before, since);
    // No comparison with a window that had nobody, or too few to show.
    const comparable = then.people >= MIN_GROUP;
    const changes = Object.fromEntries(
      (Object.keys(now.values) as (keyof TrackFigures)[]).map((key) => [key, comparable ? change(now.values[key], then.values[key]) : null]),
    ) as Record<keyof TrackFigures, number | null>;
    return { track, values: now.values, changes };
  });
}

export type Group = { name: string; orders: number; units: number };
type Line = { name: string; orderId: string; personId: string; quantity: number };

/** Orders and units per name, biggest first. Names with under MIN_GROUP buyers are merged; a merge that is still too small is left out. */
export function groupLines(lines: readonly Line[], limit = TOP): { rows: Group[]; hidden: boolean } {
  const byName = new Map<string, Line[]>();
  for (const line of lines) byName.set(line.name, [...(byName.get(line.name) ?? []), line]);
  const buyers = (rows: readonly Line[]) => new Set(rows.map((r) => r.personId)).size;
  const sum = (name: string, rows: readonly Line[]): Group => ({ name, orders: new Set(rows.map((r) => r.orderId)).size, units: rows.reduce((n, r) => n + r.quantity, 0) });
  const big = [...byName].filter(([, rows]) => buyers(rows) >= MIN_GROUP);
  const rest = [...byName].filter(([, rows]) => buyers(rows) < MIN_GROUP).flatMap(([, rows]) => rows);
  const shown = big.map(([name, rows]) => sum(name, rows)).sort((a, b) => b.units - a.units || a.name.localeCompare(b.name)).slice(0, limit);
  const merged = buyers(rest) >= MIN_GROUP;
  if (merged) shown.push(sum(OTHER, rest));
  return { rows: shown, hidden: !merged && rest.length > 0 };
}

export const bucketDays = (days: number) => (days <= 7 ? 1 : days <= 30 ? 3 : 7);

/** Ships per track over the window, in buckets ending today, beside the same buckets of the window before. */
export function shipTrend(ships: readonly { track: string | null; submittedAt: Date | null }[], tracks: readonly string[], since: Date, end: Date, days: number) {
  const size = bucketDays(days) * DAY_MS;
  const n = Math.ceil((end.getTime() - since.getTime()) / size);
  const buckets = Array.from({ length: n }, (_, i) => {
    const to = end.getTime() - (n - 1 - i) * size;
    return { from: Math.max(since.getTime(), to - size), to };
  });
  const count = (track: string, from: number, to: number) => ships.filter((s) => s.track === track && s.submittedAt && s.submittedAt.getTime() >= from && s.submittedAt.getTime() < to).length;
  const shift = days * DAY_MS;
  return {
    buckets: buckets.map((b) => ({ from: new Date(b.from).toISOString().slice(0, 10), to: new Date(b.to - 1).toISOString().slice(0, 10) })),
    series: tracks.map((track) => ({
      track,
      values: buckets.map((b) => count(track, b.from, b.to)),
      previous: buckets.map((b) => count(track, b.from - shift, b.to - shift)),
    })),
  };
}

/** A builder's main track: the one with the most approved minutes, the earlier track on a tie, none with no approved time. */
export function mainTrack(projects: readonly { track: string | null; approvedMinutes: number }[]): Track | null {
  let best: Track | null = null;
  let most = 0;
  for (const track of TRACKS) {
    const minutes = projects.filter((p) => p.track === track).reduce((sum, p) => sum + p.approvedMinutes, 0);
    if (minutes > most) [best, most] = [track, minutes];
  }
  return best;
}

export async function loadTrackStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = new Date(windowStart(now, 1).getTime() + DAY_MS);
  const recent = { gte: before, lt: end };

  const [projects, entries, orders] = await Promise.all([
    db().project.findMany({
      where: { track: { in: [...TRACKS] }, OR: [{ createdAt: recent }, { submittedAt: recent }] },
      select: { ownerId: true, track: true, status: true, createdAt: true, submittedAt: true, firstPassAt: true, approvedMinutes: true },
    }),
    db().journalEntry.findMany({ where: { createdAt: recent, tracked: false, project: { track: { in: [...TRACKS] } } }, select: { authorId: true, createdAt: true, project: { select: { track: true } } } }),
    db().shopOrder.findMany({
      where: { createdAt: { gte: since, lt: end }, status: { not: "cancelled" } },
      select: { id: true, personId: true, region: true, supplier: true, lines: { select: { quantity: true, item: { select: { name: true, reservedForId: true } } } } },
    }),
  ]);

  const buyerIds = [...new Set(orders.map((o) => o.personId))];
  const buyerProjects = buyerIds.length
    ? await db().project.findMany({ where: { ownerId: { in: buyerIds }, approvedMinutes: { gt: 0 } }, select: { ownerId: true, track: true, approvedMinutes: true } })
    : [];
  const trackOf = new Map(buyerIds.map((id) => [id, mainTrack(buyerProjects.filter((p) => p.ownerId === id))]));

  const lines = orders.flatMap((order) =>
    order.lines.map((line) => ({
      orderId: order.id,
      personId: order.personId,
      quantity: line.quantity,
      // A personal item's name could say whose it is.
      item: line.item.reservedForId ? "Personal items" : line.item.name,
      supplier: order.supplier?.trim() || UNKNOWN,
      region: order.region?.trim() || UNKNOWN,
    })),
  );
  const by = (key: "item" | "supplier" | "region") => groupLines(lines.map((line) => ({ ...line, name: line[key] })));

  const tracks = trackRows(projects, entries.map((e) => ({ authorId: e.authorId, createdAt: e.createdAt, track: e.project.track })), before, since, end);
  const trend = shipTrend(projects, tracks.filter((row) => row.values !== null).map((row) => row.track), since, end, days);

  return {
    tracks,
    // The window before is given only for a track that had enough builders then.
    trend: { ...trend, series: trend.series.map((s) => ({ ...s, previous: tracks.find((t) => t.track === s.track)?.changes?.ships == null ? null : s.previous })) },
    orders: orders.length,
    items: by("item"),
    suppliers: by("supplier"),
    regions: by("region"),
    byTrack: TRACKS.map((track) => {
      // Only items enough builders of this track bought; no merged row, since a track's own groups are small.
      const rows = groupLines(lines.filter((line) => trackOf.get(line.personId) === track).map((line) => ({ ...line, name: line.item })), TOP_PER_TRACK).rows;
      return { track, items: rows.filter((row) => row.name !== OTHER) };
    }),
  };
}

export type TrackStats = Awaited<ReturnType<typeof loadTrackStats>>;
