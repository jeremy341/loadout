// "Where projects stall" on Program stats > Builders: projects waiting at a step for STALL_DAYS or more, as of now. Aggregate only:
// no project or builder is named, and a step or track with fewer than MIN_GROUP builders is withheld or merged. Server only; the
// page is owner-gated. The sums above the loader are pure.
//   not shipped   a draft never shipped, with journal entries or Hackatime time, and nothing new on either since
//   changes       needs changes since then, not resubmitted
//   no order      approved hours, approved since then, and the builder has no shop order that was not cancelled and no accepted Custom Order
import { db } from "./db";
import { medianSpan } from "./program-people-stats";
import { trackGroups } from "./program-review-stats";
import { MIN_GROUP } from "./program-stats";
import { LIVE_PROJECT } from "./project-shelf";
import { TRACKS } from "./progress";

/** Provisional: the owner has not confirmed how long a wait counts as a stall. */
export const STALL_DAYS = 14;
const DAY_MS = 86_400_000;
const NO_TRACK = "No track";

export type Waiting = { ownerId: string; track: string | null; since: Date };

export type StallStep = {
  /** Projects waiting. Null when they belong to fewer than MIN_GROUP builders (but some). */
  count: number | null;
  medianDays: number | null;
  tracks: { track: string; count: number; medianDays: number | null }[];
};

export function stallStep(rows: readonly Waiting[], now: Date): StallStep {
  const stalled = rows
    .map((row) => ({ ownerId: row.ownerId, track: TRACKS.find((t) => t === row.track) ?? NO_TRACK, days: Math.floor((now.getTime() - row.since.getTime()) / DAY_MS) }))
    .filter((row) => row.days >= STALL_DAYS);
  const median = (of: typeof stalled) => medianSpan(of.map((row) => ({ personId: row.ownerId, hours: row.days })));
  const builders = new Set(stalled.map((row) => row.ownerId)).size;
  if (stalled.length > 0 && builders < MIN_GROUP) return { count: null, medianDays: null, tracks: [] };
  return {
    count: stalled.length,
    medianDays: median(stalled),
    tracks: trackGroups(stalled).map((group) => {
      const of = stalled.filter((row) => group.tracks.includes(row.track));
      return { track: group.name, count: of.length, medianDays: median(of) };
    }),
  };
}

const later = (a: Date | null | undefined, b: Date | null | undefined) => (a && (!b || a > b) ? a : (b ?? null));

export async function loadStallStats(now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - STALL_DAYS * DAY_MS);
  const live = { ...LIVE_PROJECT, bannedAt: null, owner: { bannedAt: null } };
  // CustomOrder has no Person relation, so its buyers are read first. "accepted" is charged; a cancelled one has left that status.
  const bought = await db().customOrder.findMany({ where: { status: "accepted" }, distinct: ["personId"], select: { personId: true } });
  const [drafts, changes, approved] = await Promise.all([
    db().project.findMany({
      where: { ...live, status: "draft", submittedAt: null, firstShippedAt: null },
      select: {
        ownerId: true,
        track: true,
        journal: { where: { tracked: false }, select: { createdAt: true, editedAt: true } },
        hackatimeProjects: { select: { personId: true, name: true } },
      },
    }),
    db().project.findMany({ where: { ...live, status: "needs-changes", statusChangedAt: { lte: cutoff } }, select: { ownerId: true, track: true, statusChangedAt: true } }),
    db().project.findMany({
      where: { ...LIVE_PROJECT, bannedAt: null, ownerId: { notIn: bought.map((row) => row.personId) }, status: "approved", approvedMinutes: { gt: 0 }, statusChangedAt: { lte: cutoff }, owner: { bannedAt: null, shopOrders: { none: { status: { not: "cancelled" } } } } },
      select: { ownerId: true, track: true, statusChangedAt: true },
    }),
  ]);

  // The last day with time on each Hackatime project that is linked to one of these drafts.
  const linked = drafts.flatMap((project) => project.hackatimeProjects);
  const days = linked.length
    ? await db().hoursDay.groupBy({ by: ["personId", "hackatimeName"], where: { personId: { in: [...new Set(linked.map((l) => l.personId))] }, seconds: { gt: 0 } }, _max: { day: true } })
    : [];
  const lastDay = new Map(days.map((row) => [`${row.personId}\n${row.hackatimeName}`, row._max.day]));

  const unshipped = drafts.flatMap((project) => {
    let since: Date | null = null;
    for (const entry of project.journal) since = later(later(entry.createdAt, entry.editedAt), since);
    for (const link of project.hackatimeProjects) since = later(lastDay.get(`${link.personId}\n${link.name}`), since);
    // Nothing journalled or tracked: the project was never started, which is not a stall.
    return since ? [{ ownerId: project.ownerId, track: project.track, since }] : [];
  });
  const waiting = (rows: typeof changes) => rows.map((row) => ({ ownerId: row.ownerId, track: row.track, since: row.statusChangedAt! }));

  return { unshipped: stallStep(unshipped, now), changes: stallStep(waiting(changes), now), noOrder: stallStep(waiting(approved), now) };
}

export type StallStats = Awaited<ReturnType<typeof loadStallStats>>;
