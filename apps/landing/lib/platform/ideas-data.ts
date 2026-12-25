// Idea reads and writes. Server only (uses the database). Pure rules are in ideas.ts.
// Every list hides banned authors, anyone blocked either way with the viewer and other sponsor guests' ideas. A list shows the newest 100 ideas of the chosen
// status, ranked by score and then newest. Idea status changes are audited (AuditEvent, action "idea.status"), as is accepting an
// application (which takes the idea). Declining and voting are not audited.
//
// API:
//   createIdea(authorId, draft)                  -> CreateResult   { ok: true, id } | { ok: false, message }; at most MAX_OPEN_IDEAS open
//   listIdeas(viewerId, status?)                 -> IdeaRow[]      status defaults to "open"
//   voteIdea(viewerId, ideaId, rawValue)         -> WriteResult    rawValue 1 or -1; one vote per person, changing it is allowed
//   applyToIdea(viewerId, ideaId, rawMessage)    -> WriteResult    one application per person; notifies the author ("idea-application")
//   decideApplication(authorId, applicationId, rawDecision)  -> WriteResult   "accept" takes the idea and declines the other pending
//                                                                applications in one transaction, then notifies the applicant; "decline" only declines
//   setIdeaStatus(actorId, ideaId, rawStatus)    -> WriteResult    the author closes or reopens; "taken" comes only from accepting
//   pageStaffIdeas(query?, page?)                -> Paged<StaffIdea>  every idea, removed ones included, newest first (owners' page)
//   removeIdea(actorId, ideaId, reason)          -> WriteResult    hides it from every builder page and tells the author
//   restoreIdea(actorId, ideaId)                 -> WriteResult    shows it again
//   WriteResult = { ok: true } | { ok: false, message }
import { LIST_PER, pageSlot, type Paged } from "@/reviewer-dash/lib/paging";
import { recordAudit } from "./audit";
import { notBlockedWith, isBlockedEitherWay, lockPairAndCheckBlock } from "./blocks-data";
import { db } from "./db";
import { tell } from "./notices";
import { clipText } from "./notifications";
import { notify } from "./notifications-data";
import { createRateLimiter } from "./rate-limit";
import { noOtherGuests } from "./sponsor-login";
import {
  canApply,
  canDecide,
  canSetIdeaStatus,
  canVote,
  checkApplicationMessage,
  checkIdeaDraft,
  checkOpenIdeaLimit,
  checkVoteValue,
  IDEA_STATUSES,
  normalizeIdeaQuery,
  parseIdeaSort,
  type IdeaStatus,
  type IdeaSort,
  rankIdeas,
  voteTotalsOf,
  type IdeaVoteTotals,
} from "./ideas";
import { Prisma } from "../generated/prisma/client";

export type WriteResult = { ok: true } | { ok: false; message: string };
export type CreateResult = { ok: true; id: string } | { ok: false; message: string };
export type IdeaRow = {
  id: string;
  authorId: string;
  title: string;
  body: string;
  status: IdeaStatus;
  createdAt: Date;
  authorHandle: string | null;
  score: number;
  up: number;
  down: number;
  myVote: 1 | -1 | 0;
  applied: boolean;
};

export type IdeaListOptions = { status?: unknown; query?: unknown; sort?: unknown };
export type VoteResult =
  | { ok: true; score: number; up: number; down: number; myVote: 1 | -1 | 0 }
  | { ok: false; message: string };

const LIST_MAX = 100;
const writeLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const voteLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const SLOW_DOWN = "Slow down a little and try again.";
const NOT_FOUND = "That idea was not found.";

// Thrown inside a transaction so that a failed guard rolls the whole write back.
class WriteRefused extends Error {
  readonly refusal: string;
  constructor(refusal: string) {
    super(refusal);
    this.refusal = refusal;
  }
}

function isStatus(raw: unknown): raw is IdeaStatus {
  return IDEA_STATUSES.includes(raw as IdeaStatus);
}

// Locks the author's Person row until the transaction ends. Every open-idea count is taken under this lock, so concurrent posts and
// reopenings cannot both take the last open slot.
async function lockAuthor(tx: Prisma.TransactionClient, authorId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${authorId} FOR UPDATE`;
}

export async function createIdea(authorId: string, raw: { title?: unknown; body?: unknown }): Promise<CreateResult> {
  if (!writeLimiter.check(`idea:${authorId}`).ok) return { ok: false, message: SLOW_DOWN };
  const draft = checkIdeaDraft(raw);
  if (!draft.ok) return draft;
  return db().$transaction(async (tx) => {
    await lockAuthor(tx, authorId);
    const author = await tx.person.findUnique({ where: { id: authorId }, select: { bannedAt: true } });
    if (!author || author.bannedAt) return { ok: false, message: "Your account cannot post ideas." } as const;
    const open = await tx.idea.count({ where: { authorId, status: "open", removedAt: null } });
    const limit = checkOpenIdeaLimit(open);
    if (!limit.ok) return limit;
    const idea = await tx.idea.create({ data: { authorId, title: draft.title, body: draft.body }, select: { id: true } });
    return { ok: true, id: idea.id } as const;
  });
}

export async function listIdeas(viewerId: string, options: IdeaListOptions = {}): Promise<IdeaRow[]> {
  const status: IdeaStatus = isStatus(options.status) ? options.status : "open";
  const query = normalizeIdeaQuery(options.query);
  const sort: IdeaSort = parseIdeaSort(options.sort);
  const where: Prisma.IdeaWhereInput = {
    status,
    removedAt: null,
    author: { bannedAt: null, ...notBlockedWith(viewerId), ...noOtherGuests(viewerId) },
    ...(query
      ? {
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { body: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const rows = await db().idea.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: LIST_MAX,
    select: {
      id: true,
      authorId: true,
      title: true,
      body: true,
      status: true,
      createdAt: true,
      author: { select: { handle: true } },
      applications: { where: { personId: viewerId }, select: { id: true }, take: 1 },
    },
  });
  const summaries = await voteSummaries(rows.map((row) => row.id), viewerId);
  const scored = rows.map((row) => ({ row, summary: summaryOf(summaries, row.id) }));
  const ranked = rankIdeas(
    scored.map((s) => ({ id: s.row.id, score: s.summary.totals.score, voteCount: s.summary.totals.count, createdAt: s.row.createdAt, row: s.row, summary: s.summary })),
    sort,
  );
  return ranked.map(({ row, summary }) => ({
    id: row.id,
    authorId: row.authorId,
    title: row.title,
    body: row.body,
    status: row.status as IdeaStatus,
    createdAt: row.createdAt,
    authorHandle: row.author.handle,
    score: summary.totals.score,
    up: summary.totals.up,
    down: summary.totals.down,
    myVote: summary.myVote,
    applied: row.applications.length > 0,
  }));
}

export type VoteSummary = { totals: IdeaVoteTotals; myVote: 1 | -1 | 0 };
const NO_VOTES: VoteSummary = { totals: voteTotalsOf(0, 0), myVote: 0 };

// Vote totals and the viewer's own vote for some ideas, from two grouped reads: one row per idea and value, and the viewer's own
// rows. The rows read do not grow with the number of votes an idea has.
export async function voteSummaries(ideaIds: readonly string[], viewerId: string): Promise<Map<string, VoteSummary>> {
  const summaries = new Map<string, VoteSummary>();
  if (ideaIds.length === 0) return summaries;
  const [counts, mine] = await Promise.all([
    db().ideaVote.groupBy({ by: ["ideaId", "value"], where: { ideaId: { in: [...ideaIds] } }, _count: { _all: true } }),
    db().ideaVote.findMany({ where: { personId: viewerId, ideaId: { in: [...ideaIds] } }, select: { ideaId: true, value: true } }),
  ]);
  const up = new Map<string, number>();
  const down = new Map<string, number>();
  for (const row of counts) {
    if (row.value > 0) up.set(row.ideaId, (up.get(row.ideaId) ?? 0) + row._count._all);
    else if (row.value < 0) down.set(row.ideaId, (down.get(row.ideaId) ?? 0) + row._count._all);
  }
  const own = new Map(mine.map((vote) => [vote.ideaId, vote.value as 1 | -1]));
  for (const id of ideaIds) {
    summaries.set(id, { totals: voteTotalsOf(up.get(id) ?? 0, down.get(id) ?? 0), myVote: own.get(id) ?? 0 });
  }
  return summaries;
}

export function summaryOf(summaries: ReadonlyMap<string, VoteSummary>, ideaId: string): VoteSummary {
  return summaries.get(ideaId) ?? NO_VOTES;
}

export async function voteIdea(viewerId: string, ideaId: unknown, rawValue: unknown): Promise<VoteResult> {
  if (!voteLimiter.check(`vote:${viewerId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof ideaId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(ideaId)) return { ok: false, message: NOT_FOUND };
  const removing = rawValue === 0 || rawValue === "0";
  const value = removing ? null : checkVoteValue(rawValue);
  if (value && !value.ok) return value;
  const idea = await db().idea.findUnique({
    where: { id: ideaId },
    select: { authorId: true, removedAt: true, author: { select: { bannedAt: true } } },
  });
  if (!idea || idea.removedAt || idea.author.bannedAt) return { ok: false, message: NOT_FOUND };
  if (await isBlockedEitherWay(viewerId, idea.authorId)) return { ok: false, message: NOT_FOUND };
  if (!removing) {
    const verdict = canVote({ viewerId, idea });
    if (!verdict.ok) return { ok: false, message: verdict.message };
  }

  if (removing) {
    await db().ideaVote.deleteMany({ where: { ideaId, personId: viewerId } });
  } else if (value?.ok) {
    await db().ideaVote.upsert({
      where: { ideaId_personId: { ideaId, personId: viewerId } },
      create: { ideaId, personId: viewerId, value: value.value },
      update: { value: value.value, votedAt: new Date() },
    });
  }

  const summary = summaryOf(await voteSummaries([ideaId], viewerId), ideaId);
  return {
    ok: true,
    score: summary.totals.score,
    up: summary.totals.up,
    down: summary.totals.down,
    myVote: summary.myVote,
  };
}

export async function applyToIdea(viewerId: string, ideaId: unknown, rawMessage: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`apply:${viewerId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof ideaId !== "string" || ideaId === "") return { ok: false, message: NOT_FOUND };
  const message = checkApplicationMessage(rawMessage);
  if (!message.ok) return message;
  const idea = await db().idea.findUnique({
    where: { id: ideaId },
    select: { id: true, title: true, authorId: true, status: true, removedAt: true, author: { select: { bannedAt: true } } },
  });
  if (!idea || idea.removedAt || idea.author.bannedAt) return { ok: false, message: NOT_FOUND };
  if (await isBlockedEitherWay(viewerId, idea.authorId)) return { ok: false, message: NOT_FOUND };
  const existing = await db().ideaCollabApplication.findUnique({
    where: { ideaId_personId: { ideaId, personId: viewerId } },
    select: { id: true },
  });
  const verdict = canApply({ viewerId, idea, alreadyApplied: existing !== null });
  if (!verdict.ok) return { ok: false, message: verdict.message };

  try {
    await db().$transaction(async (tx) => {
      // Checked again under the pair's lock: a block that committed since the check above refuses this application.
      if (await lockPairAndCheckBlock(tx, viewerId, idea.authorId)) throw new WriteRefused(NOT_FOUND);
      // A shared lock on the idea, read again under it: an accept takes the idea with an exclusive write, so it waits for this
      // application and then declines it, and an accept that committed first is seen here as a refusal.
      await tx.$queryRaw`SELECT "id" FROM "Idea" WHERE "id" = ${ideaId} FOR SHARE`;
      const current = await tx.idea.findUnique({ where: { id: ideaId }, select: { status: true, removedAt: true } });
      if (current?.status !== "open" || current.removedAt) throw new WriteRefused("This idea is not taking applications.");
      await tx.ideaCollabApplication.create({ data: { ideaId, personId: viewerId, message: message.message } });
    });
  } catch (e) {
    if (e instanceof WriteRefused) return { ok: false, message: e.refusal };
    // A double submit: the application exists, which is what the person asked for.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: true };
    throw e;
  }
  const applicant = await db().person.findUnique({ where: { id: viewerId }, select: { handle: true } });
  await notify(idea.authorId, "idea-application", {
    title: clipText(`${applicant?.handle ?? "A builder"} wants to help with "${idea.title}"`, 120),
    href: `/dashboard/ideas/${idea.id}`,
  });
  return { ok: true };
}

export async function decideApplication(authorId: string, applicationId: unknown, rawDecision: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`decide:${authorId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof applicationId !== "string" || applicationId === "") return { ok: false, message: "That application was not found." };
  if (rawDecision !== "accept" && rawDecision !== "decline") return { ok: false, message: "Choose accept or decline." };
  const application = await db().ideaCollabApplication.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      status: true,
      personId: true,
      idea: { select: { id: true, title: true, authorId: true, status: true, removedAt: true } },
    },
  });
  if (!application || application.idea.removedAt) return { ok: false, message: "That application was not found." };
  const verdict = canDecide({ actorId: authorId, idea: application.idea, application });
  if (!verdict.ok) return { ok: false, message: verdict.message };

  if (rawDecision === "decline") {
    // The status is checked again in the write: an accept that committed after the read above leaves nothing to decline.
    const declined = await db().ideaCollabApplication.updateMany({ where: { id: application.id, status: "pending" }, data: { status: "declined" } });
    if (declined.count !== 1) return { ok: false, message: "This application was already answered." };
    return { ok: true };
  }

  try {
    await db().$transaction(async (tx) => {
      // Both conditional updates are race guards, and a refusal rolls back the lot. The idea must still be open: only one accept can
      // move it to taken. It is written first, so a second accept waits here holding nothing the first still needs. The application
      // must still be pending: a decline that committed first must not be followed by an accept.
      const taken = await tx.idea.updateMany({ where: { id: application.idea.id, status: "open", removedAt: null }, data: { status: "taken" } });
      if (taken.count !== 1) throw new WriteRefused("This idea is not taking applications.");
      const answered = await tx.ideaCollabApplication.updateMany({ where: { id: application.id, status: "pending" }, data: { status: "accepted" } });
      if (answered.count !== 1) throw new WriteRefused("This application was already answered.");
      await tx.ideaCollabApplication.updateMany({
        where: { ideaId: application.idea.id, status: "pending", NOT: { id: application.id } },
        data: { status: "declined" },
      });
      await recordAudit(tx, {
        actorId: authorId,
        action: "idea.status",
        targetType: "Idea",
        targetId: application.idea.id,
        reason: "Author accepted a collaborator, so the idea is taken.",
        before: { status: "open" },
        after: { status: "taken" },
      });
    });
  } catch (error) {
    if (error instanceof WriteRefused) return { ok: false, message: error.refusal };
    throw error;
  }

  await notify(application.personId, "idea-application", {
    title: clipText(`Your application for "${application.idea.title}" was accepted`, 120),
    href: `/dashboard/ideas/${application.idea.id}`,
  });
  return { ok: true };
}

export async function setIdeaStatus(actorId: string, ideaId: unknown, rawStatus: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`status:${actorId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof ideaId !== "string" || ideaId === "") return { ok: false, message: NOT_FOUND };
  const owner = await db().idea.findUnique({ where: { id: ideaId }, select: { authorId: true } });
  if (!owner) return { ok: false, message: NOT_FOUND };
  const next = rawStatus as IdeaStatus;

  return db().$transaction(async (tx) => {
    // The author's lock comes first, as in createIdea, so the open count checked below cannot change before the write.
    await lockAuthor(tx, owner.authorId);
    const idea = await tx.idea.findUnique({ where: { id: ideaId }, select: { id: true, authorId: true, status: true, removedAt: true } });
    if (!idea || idea.removedAt) return { ok: false, message: NOT_FOUND } as const;
    const openCount = await tx.idea.count({ where: { authorId: idea.authorId, status: "open", removedAt: null } });
    const verdict = canSetIdeaStatus({ actorId, idea, next: rawStatus, openCount });
    if (!verdict.ok) return { ok: false, message: verdict.message } as const;
    // The write names the status it checked, so an acceptance that committed in between is not overwritten.
    const moved = await tx.idea.updateMany({ where: { id: idea.id, status: idea.status }, data: { status: next } });
    if (moved.count === 0) return { ok: false, message: "That idea changed while you were saving. Refresh the page and try again." } as const;
    await recordAudit(tx, {
      actorId,
      action: "idea.status",
      targetType: "Idea",
      targetId: idea.id,
      reason: "Author changed the status of their own idea.",
      before: { status: idea.status },
      after: { status: next },
    });
    return { ok: true } as const;
  });
}

// ---- Staff moderation. The caller checks the person's role; these only do the write and record it. ----

export type StaffIdea = { id: string; authorId: string; authorName: string; title: string; body: string; createdAt: Date; removedAt: Date | null; removedByName: string; removeReason: string };

export async function pageStaffIdeas(rawQuery?: string, page?: string, per = LIST_PER): Promise<Paged<StaffIdea>> {
  const query = normalizeIdeaQuery(rawQuery);
  const where = query ? { title: { contains: query, mode: "insensitive" as const } } : {};
  const slot = pageSlot(page, await db().idea.count({ where }), per);
  const rows = await db().idea.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: slot.skip,
    take: per,
    select: { id: true, authorId: true, title: true, body: true, createdAt: true, removedAt: true, removedBy: true, removeReason: true, author: { select: { displayName: true } } },
  });
  const removers = await db().person.findMany({ where: { id: { in: rows.flatMap((row) => (row.removedBy ? [row.removedBy] : [])) } }, select: { id: true, displayName: true } });
  const names = new Map(removers.map((person) => [person.id, person.displayName]));
  return {
    ...slot,
    rows: rows.map((row) => ({
      id: row.id,
      authorId: row.authorId,
      authorName: row.author.displayName,
      title: row.title,
      body: row.body,
      createdAt: row.createdAt,
      removedAt: row.removedAt,
      removedByName: names.get(row.removedBy ?? "") ?? "",
      removeReason: row.removeReason ?? "",
    })),
  };
}

export async function removeIdea(actorId: string, ideaId: string, rawReason: unknown): Promise<WriteResult> {
  const reason = typeof rawReason === "string" ? rawReason.trim().slice(0, 500) : "";
  if (!reason) return { ok: false, message: "A reason is required to remove an idea." };
  const at = new Date();
  const removed = await db().$transaction(async (tx) => {
    const done = await tx.idea.updateMany({ where: { id: ideaId, removedAt: null }, data: { removedAt: at, removedBy: actorId, removeReason: reason } });
    if (done.count !== 1) return null;
    await recordAudit(tx, { actorId, action: "idea.remove", targetType: "Idea", targetId: ideaId, reason, after: { removed: true } });
    return tx.idea.findUnique({ where: { id: ideaId }, select: { authorId: true, title: true } });
  });
  if (!removed) return { ok: false, message: "That idea was not found, or it is already removed." };
  await tell(removed.authorId, "moderation", { title: clipText(`Your idea "${removed.title}" was removed`, 120), body: `Reason: ${reason}` }, `idea-removed:${ideaId}:${at.getTime()}`);
  return { ok: true };
}

export async function restoreIdea(actorId: string, ideaId: string): Promise<WriteResult> {
  const restored = await db().$transaction(async (tx) => {
    const done = await tx.idea.updateMany({ where: { id: ideaId, removedAt: { not: null } }, data: { removedAt: null, removedBy: null, removeReason: null } });
    if (done.count !== 1) return false;
    await recordAudit(tx, { actorId, action: "idea.restore", targetType: "Idea", targetId: ideaId, reason: "Restored a removed idea.", after: { removed: false } });
    return true;
  });
  return restored ? { ok: true } : { ok: false, message: "That idea was not found, or it is not removed." };
}
