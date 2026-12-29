// Community reads and writes. Server only (uses the database). The pure rules and the still-fixture parts live in
// community.ts; this file only picks rows. The fronts it serves:
//   - Goals (CommunityGoal): open goals first, closed ones after, each with its reward levels. The target is staff-written in
//     the reviewer Community Goals desk; the current figure is too, unless the goal counts from real data
//     (community-goals.ts). The local seed script does not add goal rows.
//   - News (News): the staff-authored programme notes, newest first, with the author's handle when they have one.
//   - Events (Event) with the live RSVP count (EventRsvp): a stopped event is not listed, because a stop closes it for
//     builders immediately (the reviewer site's Stop says so).
//   - The leaderboard: the same nightly snapshot totals that serve /api/v1/leaderboards/hours (lib/platform/api-v1/
//     queries-data.ts), filtered to people who turned stats on. The math is theirs; this file never recomputes hours.
import { LIVE_PROJECT } from "./project-shelf";
import { Prisma } from "../generated/prisma/client";
import { latestSnapshot, visibleStatsPeople } from "./api-v1/queries-data";
import { notBlockedWith } from "./blocks-data";
import { db } from "./db";
import { eraPointsFromMinutes, isRsvpOpen, visibleSnapshotRows, type CommunityGoalView, type GoalMetric, type LeaderRow, type LeaderboardRange } from "./community";
import { goalCurrent, goalMetric, type GoalLevel } from "./community-goals";
import { createRateLimiter } from "./rate-limit";
import { LEADERBOARD_SIZE } from "./stats";

// ---- Goals ----

export type GoalRow = CommunityGoalView & { metric: GoalMetric; track: string | null; startsAt: Date | null; levels: GoalLevel[] };

// Every goal, the open ones first (oldest first, newest ones after them), then the closed ones by the time they closed.
// A closed goal stays on the page with its closed date, because a shared goal that was met is part of the story.
export async function listGoals(): Promise<GoalRow[]> {
  const rows = await db().communityGoal.findMany({
    orderBy: [{ closedAt: "asc" }, { createdAt: "asc" }],
    include: { levels: { orderBy: { threshold: "asc" }, select: { id: true, threshold: true, reward: true } } },
  });
  const open = rows.filter((row) => row.closedAt === null);
  const closed = rows.filter((row) => row.closedAt !== null).sort((a, b) => (a.closedAt as Date).getTime() - (b.closedAt as Date).getTime());
  return Promise.all([...open, ...closed].map(async (row) => ({
    id: row.id,
    key: row.key,
    title: row.title,
    body: row.body,
    current: await goalCurrent(row),
    target: row.target,
    endsAt: row.endsAt,
    closedAt: row.closedAt,
    metric: goalMetric(row.metric),
    track: row.track,
    startsAt: row.startsAt,
    levels: row.levels,
  })));
}

export async function openGoals(): Promise<GoalRow[]> {
  return (await listGoals()).filter((goal) => goal.closedAt === null);
}

// ---- Era contributions ----

export type EraContribution = { id: string; title: string; handle: string | null; points: number };

const ERA_LATEST = 3;
// Projects that have added at least one Era Point: an hour or more approved, not banned, owner not banned.
const ERA_COUNTED_WHERE = { ...LIVE_PROJECT, status: { not: "banned" }, approvedMinutes: { gte: 60 }, owner: { bannedAt: null } } as const;

// What This Era shows beside the meter: the viewer's own Era Points and the projects that added points most recently, newest
// first. It is a feed, not a ranking. A builder blocked either way is left out of the feed, as in Explore.
export async function eraContributions(viewerId: string): Promise<{ yours: number; latest: EraContribution[] }> {
  const [latest, mine] = await Promise.all([
    db().project.findMany({
      where: { ...ERA_COUNTED_WHERE, owner: { bannedAt: null, ...notBlockedWith(viewerId) } },
      orderBy: [{ statusChangedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      take: ERA_LATEST,
      select: { id: true, title: true, approvedMinutes: true, owner: { select: { handle: true } } },
    }),
    db().project.findMany({ where: { ...ERA_COUNTED_WHERE, ownerId: viewerId }, select: { approvedMinutes: true } }),
  ]);
  return {
    yours: mine.reduce((sum, row) => sum + eraPointsFromMinutes(row.approvedMinutes), 0),
    latest: latest.map((row) => ({ id: row.id, title: row.title, handle: row.owner.handle, points: eraPointsFromMinutes(row.approvedMinutes) })),
  };
}

// ---- News ----

export type NewsRow = { id: string; title: string; body: string; authorHandle: string | null; publishedAt: Date; authorId: string };

const NEWS_FIELDS = { id: true, title: true, body: true, publishedAt: true, authorId: true } as const;

// The author handles for a set of Person rows. A banned author's handle is left out, the same way a banned builder's handle is never
// shown elsewhere; an author with no handle left, or no row at all, has none, and the page then shows the anonymous author.
export function authorHandles(people: readonly { id: string; handle: string | null; bannedAt: Date | null }[]): Map<string, string | null> {
  return new Map(people.filter((person) => person.bannedAt === null).map((person) => [person.id, person.handle]));
}

// One note as the pages show it, with the author's handle (null when the author is anonymous or banned).
export function newsRowFrom(
  row: { id: string; title: string; body: string; publishedAt: Date; authorId: string },
  handles: ReadonlyMap<string, string | null>,
): NewsRow {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    publishedAt: row.publishedAt,
    authorId: row.authorId,
    authorHandle: handles.get(row.authorId) ?? null,
  };
}

async function handlesFor(authorIds: readonly string[]): Promise<Map<string, string | null>> {
  const people = await db().person.findMany({
    where: { id: { in: [...new Set(authorIds)] } },
    select: { id: true, handle: true, bannedAt: true },
  });
  return authorHandles(people);
}

// The programme notes, newest first. News keeps the author's Person id but no relation column, so the authors are read
// separately (authorHandles).
export async function listNews(limit = 50, skip = 0): Promise<NewsRow[]> {
  const rows = await db().news.findMany({ orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: limit, skip, select: NEWS_FIELDS });
  const handles = await handlesFor(rows.map((row) => row.authorId));
  return rows.map((row) => newsRowFrom(row, handles));
}

export async function countNews(): Promise<number> {
  return db().news.count();
}

// One note for its page. An unknown id is null, and the page answers 404.
export async function getNewsItem(id: string): Promise<NewsRow | null> {
  const row = await db().news.findFirst({ where: { id }, select: NEWS_FIELDS });
  if (!row) return null;
  return newsRowFrom(row, await handlesFor([row.authorId]));
}

// ---- Events and RSVPs ----

export type EventRow = {
  id: string;
  title: string;
  body: string;
  kind: string;
  startsAt: Date;
  endsAt: Date | null;
  rsvpCount: number;
  viewerGoing: boolean;
};

// The filters every read of an event shares. A stopped event is closed for builders at once, so it is neither listed nor opened.
export const LIVE_EVENT_WHERE = { stoppedAt: null } as const;
// Banned builders' RSVPs are not counted.
export const COUNTED_RSVP_WHERE = { person: { bannedAt: null } } as const;

type EventRecord = { id: string; title: string; body: string; kind: string; startsAt: Date; endsAt: Date | null; stoppedAt: Date | null };

export function toEventRow(row: EventRecord, rsvpCount: number, viewerGoing: boolean): EventRow {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    kind: row.kind,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    rsvpCount,
    viewerGoing,
  };
}

// The page for one event: null when there is no such event or it was stopped (the page answers 404).
export function eventPageRow(row: EventRecord | null, rsvpCount: number, viewerGoing: boolean): EventRow | null {
  if (!row || row.stoppedAt !== null) return null;
  return toEventRow(row, rsvpCount, viewerGoing);
}

// The events builders may act on: not stopped, soonest first. The RSVP count is the live count of EventRsvp rows (banned
// builders' rows are left out of the count, and the page shows the whole number only, never who is going).
export async function listEvents(viewerId: string): Promise<EventRow[]> {
  const rows = await db().event.findMany({ where: LIVE_EVENT_WHERE, orderBy: { startsAt: "asc" } });
  const ids = rows.map((row) => row.id);
  const [counts, mine] = await Promise.all([
    db().eventRsvp.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, ...COUNTED_RSVP_WHERE }, _count: { _all: true } }),
    db().eventRsvp.findMany({ where: { personId: viewerId, eventId: { in: ids } }, select: { eventId: true } }),
  ]);
  const countOf = new Map(counts.map((row) => [row.eventId, row._count._all]));
  const going = new Set(mine.map((row) => row.eventId));
  return rows.map((row) => toEventRow(row, countOf.get(row.id) ?? 0, going.has(row.id)));
}

// One event for its page, with the same filters as the list. Null for an unknown or stopped event.
export async function getEvent(viewerId: string, id: string): Promise<EventRow | null> {
  const row = await db().event.findFirst({ where: { id, ...LIVE_EVENT_WHERE } });
  if (!row) return null;
  const [count, mine] = await Promise.all([
    db().eventRsvp.count({ where: { eventId: id, ...COUNTED_RSVP_WHERE } }),
    db().eventRsvp.findFirst({ where: { eventId: id, personId: viewerId }, select: { id: true } }),
  ]);
  return eventPageRow(row, count, mine !== null);
}

export type RsvpResult = { ok: true; going: boolean } | { ok: false; message: string };

const rsvpLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const SLOW_DOWN: RsvpResult = { ok: false, message: "Slow down a little and try again." };
const NOT_FOUND: RsvpResult = { ok: false, message: "That event is not taking RSVPs." };

// One builder's RSVP in or out. The pre-read decides whether this request is adding or removing; the event row lock then
// serializes that decision with a stop or end-time edit. Two concurrent adds still meet at the unique pair and both report
// the requested going state.
export async function toggleRsvp(viewerId: string, eventId: string): Promise<RsvpResult> {
  if (!rsvpLimiter.check(`rsvp:${viewerId}`).ok) return SLOW_DOWN;
  const existing = await db().eventRsvp.findUnique({ where: { eventId_personId: { eventId, personId: viewerId } }, select: { id: true } });
  try {
    return await db().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
      const event = await tx.event.findUnique({
        where: { id: eventId },
        select: { startsAt: true, endsAt: true, stoppedAt: true },
      });
      if (!event || event.stoppedAt) return NOT_FOUND;
      if (!isRsvpOpen({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: event.stoppedAt })) {
        return { ok: false, message: "RSVPs for that event have closed." };
      }

      if (existing) {
        await tx.eventRsvp.deleteMany({ where: { eventId, personId: viewerId } });
        return { ok: true, going: false };
      }
      await tx.eventRsvp.create({ data: { eventId, personId: viewerId } });
      return { ok: true, going: true };
    });
  } catch (e) {
    // A concurrent add raced the unique event/person pair; the requested going state is in place.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: true, going: true };
    throw e;
  }
}

// ---- Leaderboard ----

// `you` is the viewer's own handle when their row is on the board.
export type LeaderboardView = { range: LeaderboardRange; asOf: string | null; rows: LeaderRow[]; you: string | null };

// The leaderboard, from the nightly snapshot that /api/v1/leaderboards/hours serves. Only people who turned statsVisible on
// and still have a handle are listed, checked on every read, so turning stats off takes effect at once even though the
// snapshot is written nightly. Given a viewer, a builder with a block either way between them is left out too. Equal hours share
// a rank (rankRows); the hours themselves are the snapshot's.
export async function leaderboard(range: LeaderboardRange, viewerId?: string): Promise<LeaderboardView> {
  const row = await latestSnapshot(`leaderboard-${range}`);
  const stored = (row?.data as { rows?: { personId: string; hours: number }[] } | undefined)?.rows ?? [];
  const visible = await visibleStatsPeople(stored.map((entry) => entry.personId));
  if (viewerId && visible.size > 0) {
    const shown = await db().person.findMany({ where: { id: { in: [...visible.keys()] }, ...notBlockedWith(viewerId) }, select: { id: true } });
    const kept = new Set(shown.map((person) => person.id));
    for (const id of [...visible.keys()]) if (!kept.has(id)) visible.delete(id);
  }
  const rows = visibleSnapshotRows(stored, visible, LEADERBOARD_SIZE);
  return { range, asOf: row ? row.day.toISOString().slice(0, 10) : null, rows, you: (viewerId ? visible.get(viewerId) : undefined) ?? null };
}
