// The owner's Program stats page: signups, signup retention, ships, review turnaround and verdicts per reviewer. Counts and display
// names only, no other personal details. Server only (loadProgramStats uses the database); the sums above it are pure.
//
// The window is `days` UTC calendar days ending on the day of `now`, that day included: today for the presets, the To date for a
// custom range. Every loader bounds its queries at the end of that day.
import { db } from "./db";
import { TRACKS } from "./progress";

export const STAT_WINDOWS = [1, 7, 30, 90] as const;
/** A number of days: one of STAT_WINDOWS, or the length of a custom range. */
export type StatWindow = number;
export const MAX_RANGE_DAYS = 366;

const DAY_MS = 86_400_000;
const LEADERBOARD_ROWS = 10;

export function statWindow(value: unknown): StatWindow {
  return STAT_WINDOWS.find((days) => String(days) === value) ?? 30;
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/** A real YYYY-MM-DD date, else null. */
function dayValue(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return !Number.isNaN(time) && dayKey(new Date(time)) === value ? value : null;
}

export type StatRange = {
  days: StatWindow;
  /** First and last day, YYYY-MM-DD. */
  from: string;
  to: string;
  /** An instant on the last day: what the loaders take as `now`. */
  end: Date;
  /** The real time, for figures that are as they stand now. */
  clock: Date;
  custom: boolean;
};

/**
 * The range a page address asks for. `from` and `to` together make a custom range: reversed dates are swapped, neither passes today
 * (UTC), and at most MAX_RANGE_DAYS are kept, the latest ones. With either missing or not a date, the `days` preset applies.
 */
export function statRange(query: { days?: unknown; from?: unknown; to?: unknown }, clock: Date = new Date()): StatRange {
  const today = dayKey(clock);
  let from = dayValue(query.from);
  let to = dayValue(query.to);
  if (from === null || to === null) {
    const days = statWindow(query.days);
    return { days, from: dayKey(windowStart(clock, days)), to: today, end: clock, clock, custom: false };
  }
  if (from > to) [from, to] = [to, from];
  if (to > today) to = today;
  if (from > to) from = to;
  const end = to === today ? clock : new Date(`${to}T23:59:59.999Z`);
  const earliest = dayKey(windowStart(end, MAX_RANGE_DAYS));
  if (from < earliest) from = earliest;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  return { days, from, to, end, clock, custom: true };
}

/** Midnight UTC of the first day in the window. */
export function windowStart(now: Date, days: number): Date {
  return new Date(Date.parse(`${dayKey(now)}T00:00:00.000Z`) - (days - 1) * DAY_MS);
}

/** A figure's change against the window of the same length just before. Null when either side has nothing to compare. */
export function change(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : Math.round((current - previous) * 10) / 10;
}

/** One count per UTC day of the window, oldest first, zeros included. */
export function perDay(dates: readonly Date[], now: Date, days: number): { day: string; count: number }[] {
  const first = windowStart(now, days).getTime();
  const out = Array.from({ length: days }, (_, i) => ({ day: dayKey(new Date(first + i * DAY_MS)), count: 0 }));
  for (const date of dates) {
    const bucket = out[Math.floor((date.getTime() - first) / DAY_MS)];
    if (bucket) bucket.count += 1;
  }
  return out;
}

/** Ships per track, in the usual track order; "No track" only when some ship has none. */
export function byTrack(tracks: readonly (string | null)[]): { track: string; count: number }[] {
  const out = TRACKS.map((track) => ({ track: track as string, count: tracks.filter((t) => t === track).length }));
  const other = tracks.length - out.reduce((sum, row) => sum + row.count, 0);
  return other > 0 ? [...out, { track: "No track", count: other }] : out;
}

export const OTHER_TRACKS = "Other";
/** A group of fewer builders than this is never named. */
export const MIN_GROUP = 3;

/** The tracks with enough builders behind their ships to be shown by name. */
export function namedTracks(ships: readonly { track: string | null; ownerId: string }[]): Set<string> {
  return new Set<string>(TRACKS.filter((track) => new Set(ships.filter((s) => s.track === track).map((s) => s.ownerId)).size >= MIN_GROUP));
}

/** Median and average hours from ship to first pass, one decimal. A first pass dated before its ship is left out. */
export function turnaround(rows: readonly { submittedAt: Date | null; firstPassAt: Date | null }[]) {
  const hours = rows
    .flatMap((row) => (row.submittedAt && row.firstPassAt ? [(row.firstPassAt.getTime() - row.submittedAt.getTime()) / 3_600_000] : []))
    .filter((h) => h >= 0)
    .sort((a, b) => a - b);
  const n = hours.length;
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    ships: n,
    medianHours: n ? round((hours[Math.floor((n - 1) / 2)]! + hours[Math.ceil((n - 1) / 2)]!) / 2) : null,
    averageHours: n ? round(hours.reduce((sum, h) => sum + h, 0) / n) : null,
  };
}

/** How many weekly signup groups a window shows: enough to cover it, and never fewer than four. */
export function cohortWeeks(days: number): number {
  return Math.max(4, Math.ceil(days / 7));
}

/** Seven-day signup groups ending today, newest first: how many joined, and how many of those have shipped at any time since. */
export function cohorts(people: readonly { createdAt: Date; shipped: boolean }[], now: Date, weeks: number) {
  return Array.from({ length: weeks }, (_, i) => {
    const start = windowStart(now, 7 * (i + 1));
    const end = new Date(start.getTime() + 7 * DAY_MS);
    const joined = people.filter((p) => p.createdAt >= start && p.createdAt < end);
    return { from: dayKey(start), to: dayKey(new Date(end.getTime() - DAY_MS)), joined: joined.length, shipped: joined.filter((p) => p.shipped).length };
  });
}

export async function loadProgramStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const weeks = cohortWeeks(days);
  const before = windowStart(since, days + 1);
  const cohortStart = windowStart(now, weeks * 7);
  const end = new Date(windowStart(now, 1).getTime() + DAY_MS);
  const [people, ships, payouts] = await Promise.all([
    db().person.findMany({
      // Back to whichever reaches further: the cohorts or the window before this one.
      where: { createdAt: { gte: cohortStart < before ? cohortStart : before, lt: end } },
      // Shipped: a first ship on record, or a ship waiting now. A ship taken back still counts.
      select: { createdAt: true, projects: { where: { OR: [{ firstShippedAt: { not: null } }, { submittedAt: { not: null } }] }, select: { id: true }, take: 1 } },
    }),
    db().project.findMany({ where: { submittedAt: { gte: before, lt: end } }, select: { submittedAt: true, track: true, firstPassAt: true, ownerId: true } }),
    db().reviewPayout.groupBy({ by: ["reviewerId"], where: { status: { not: "cancelled" }, createdAt: { gte: since, lt: end } }, _count: { _all: true }, _sum: { amountTenths: true } }),
  ]);
  const top = [...payouts].sort((a, b) => b._count._all - a._count._all || a.reviewerId.localeCompare(b.reviewerId)).slice(0, LEADERBOARD_ROWS);
  const named = top.length ? await db().person.findMany({ where: { id: { in: top.map((row) => row.reviewerId) } }, select: { id: true, displayName: true } }) : [];
  const names = new Map(named.map((p) => [p.id, p.displayName]));
  const verdictsBefore = await db().reviewPayout.groupBy({ by: ["reviewerId"], where: { status: { not: "cancelled" }, createdAt: { gte: before, lt: since } }, _count: { _all: true } });
  const current = ships.filter((s) => s.submittedAt! >= since);
  const earlier = ships.filter((s) => s.submittedAt! < since);
  const joinedBefore = people.filter((p) => p.createdAt >= before && p.createdAt < since).length;
  const times = turnaround(current);
  const timesBefore = turnaround(earlier);
  const signups = perDay(people.map((p) => p.createdAt), now, days);
  const shipped = perDay(current.map((s) => s.submittedAt!), now, days);
  const total = (rows: readonly { count: number }[]) => rows.reduce((sum, row) => sum + row.count, 0);
  const tracksNamed = namedTracks(current);
  const earlierNamed = namedTracks(earlier);
  const nameOf = (track: string | null) => (track && tracksNamed.has(track) ? track : OTHER_TRACKS);
  const series = [...TRACKS.filter((t) => tracksNamed.has(t)), ...(current.some((s) => nameOf(s.track) === OTHER_TRACKS) ? [OTHER_TRACKS] : [])];
  return {
    days,
    signups,
    // Each day's figure in the window before, day for day.
    signupsBefore: perDay(people.map((p) => p.createdAt), windowStart(now, days + 1), days).map((row) => row.count),
    shipsBefore: perDay(earlier.map((s) => s.submittedAt!), windowStart(now, days + 1), days).map((row) => row.count),
    cohorts: cohorts(people.map((p) => ({ createdAt: p.createdAt, shipped: p.projects.length > 0 })), now, weeks),
    ships: shipped.map((row) => ({ ...row, tracks: series.map((name) => ({ track: name, count: current.filter((s) => dayKey(s.submittedAt!) === row.day && nameOf(s.track) === name).length })) })),
    tracks: series.map((name) => ({
      track: name,
      count: current.filter((s) => nameOf(s.track) === name).length,
      // Compared only when the window before also had enough builders on the track.
      change: earlierNamed.has(name) ? current.filter((s) => s.track === name).length - earlier.filter((s) => s.track === name).length : null,
    })),
    turnaround: times,
    totals: { signups: total(signups), ships: total(shipped) },
    // Against the window before. A window with no signups or ships gives no comparison.
    changes: {
      signups: change(total(signups), joinedBefore || null),
      ships: change(total(shipped), earlier.length || null),
      medianHours: change(times.medianHours, timesBefore.medianHours),
      averageHours: change(times.averageHours, timesBefore.averageHours),
    },
    reviewers: top.map((row) => ({
      id: row.reviewerId,
      name: names.get(row.reviewerId) ?? "Former staff",
      verdicts: row._count._all,
      payOre: (row._sum.amountTenths ?? 0) / 10,
      change: verdictsBefore.length ? row._count._all - (verdictsBefore.find((b) => b.reviewerId === row.reviewerId)?._count._all ?? 0) : null,
    })),
  };
}

export type ProgramStats = Awaited<ReturnType<typeof loadProgramStats>>;
