// The owner's Program stats page: signups, signup retention, ships, review turnaround and verdicts per reviewer. Counts and display
// names only, no other personal details. Server only (loadProgramStats uses the database); the sums above it are pure.
//
// The window is the last `days` UTC calendar days, today included.
import { db } from "./db";
import { TRACKS } from "./progress";

export const STAT_WINDOWS = [7, 30, 90] as const;
export type StatWindow = (typeof STAT_WINDOWS)[number];

const DAY_MS = 86_400_000;
const LEADERBOARD_ROWS = 10;

export function statWindow(value: unknown): StatWindow {
  return STAT_WINDOWS.find((days) => String(days) === value) ?? 30;
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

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
  const [people, ships, payouts] = await Promise.all([
    db().person.findMany({
      // Back to whichever reaches further: the cohorts or the window before this one.
      where: { createdAt: { gte: cohortStart < before ? cohortStart : before } },
      // Shipped: a first ship on record, or a ship waiting now. A ship taken back still counts.
      select: { createdAt: true, projects: { where: { OR: [{ firstShippedAt: { not: null } }, { submittedAt: { not: null } }] }, select: { id: true }, take: 1 } },
    }),
    db().project.findMany({ where: { submittedAt: { gte: before } }, select: { submittedAt: true, track: true, firstPassAt: true, ownerId: true } }),
    db().reviewPayout.groupBy({ by: ["reviewerId"], where: { status: { not: "cancelled" }, createdAt: { gte: since } }, _count: { _all: true }, _sum: { amountOre: true } }),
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
      payOre: row._sum.amountOre ?? 0,
      change: verdictsBefore.length ? row._count._all - (verdictsBefore.find((b) => b.reviewerId === row.reviewerId)?._count._all ?? 0) : null,
    })),
  };
}

export type ProgramStats = Awaited<ReturnType<typeof loadProgramStats>>;
