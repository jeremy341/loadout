"use server";

// The review desk's smaller actions (the Pixl features added after review-actions.ts): Flagship mark, second-pass checklist,
// editing a submission, removing first-pass pay, a deadline extension, and the owner's self-review exceptions. Same shape as
// review-actions.ts: (previous state, FormData) -> FormState, a signed in reviewer, the gate from review-decisions.ts, then one
// transaction with its audit row. None of them writes a ledger row.
// Form fields: `ship` (the number the desk shows), plus:
//   setFlagship            flagship ("1" to mark, anything else to remove)
//   setSecondPassCheck     field (time | hours | evidence), checked ("true")
//   editSubmission         editedName, editedRepoUrl, editedDemoUrl, editedDescription (empty keeps the current value)
//   liftProjectBan         reason                                    (owner)
//   removeShipPayout       reason
//   setProjectArchived     archived ("1" to archive, anything else to unarchive), reason        (owner)
//   setProjectRejected     rejected ("1" to reject, anything else to restore), reason           (owner)
//   extendSubmission       reason
//   grantSelfReview        personId, days (1 to 30), reason          (owner; no ship)
//   revokeSelfReview       id                                        (owner; no ship)
import { revalidatePath } from "next/cache";
import type { Prisma } from "../generated/prisma/client";
import { clearJournalDecisions } from "./journal-decisions";
import type { FormState } from "./actions";
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";
import { projectRejected, projectRestored, tellMany } from "./notices";
import { lockShipCredit, releasePendingFor } from "./project-credit-data";
import { canonicalStatus, statusesIn } from "./project-status";
import { payoutRemovalNote, removeFirstPassPayout } from "./payout-removal";
import { checkLinkUrl } from "./profile";
import { PROJECT_DESCRIPTION_MAX, titleProblem } from "./projects";
import { grantSelfReviewException } from "./records-data";
import { loadDeskShip, type DeskShip } from "./review-data";
import {
  mayCheckSecondPass,
  mayEditSubmission,
  mayExtendDeadline,
  mayFlagship,
  mayRemovePayout,
  mayShelve,
  type ReviewActor,
} from "./review-decisions";
import { listSelfReviewCandidates, SELF_REVIEW_DEFAULT_DAYS, SELF_REVIEW_MAX_DAYS } from "./self-review";
import { requireAccess } from "./session";
import { EXTENSION_HOURS, submissionDeadline, utcLabel } from "./submission-deadline";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");
const error = (message: string, field?: string): FormState => ({ status: "error", message, field });
const saved = (message: string): FormState => ({ status: "saved", message });
const NOT_FOUND = "That project was not found.";
const CHANGED = "This project changed while you were working. Reload the page and try again.";
const CHECKS = ["time", "hours", "evidence"];

async function context() {
  const viewer = await requireAccess("reviewer");
  const actor: ReviewActor = {
    id: viewer.id,
    isOwner: viewer.access.isOwner,
    isReviewer: viewer.access.isReviewer,
    canSecondPass: viewer.access.canSecondPass,
    reviewQueues: viewer.access.reviewQueues,
  };
  return { viewer, actor };
}

// A real ship by its desk number.
async function shipFrom(formData: FormData): Promise<DeskShip | null> {
  const seq = Number(text(formData.get("ship")).trim());
  return Number.isSafeInteger(seq) && seq > 0 ? loadDeskShip({ seq }) : null;
}

// One guarded update and its audit row; a write that matches nothing means the ship changed under the reviewer.
async function change(
  ship: DeskShip,
  where: Prisma.ProjectWhereInput,
  data: Prisma.ProjectUpdateManyMutationInput,
  event: { actorId: string; action: string; reason: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue },
  message: string,
  // Runs first, so it can take its locks before the project row is written.
  first?: (tx: Prisma.TransactionClient) => Promise<(() => Promise<unknown>) | void>,
): Promise<FormState> {
  const done = await db().$transaction(async (tx) => {
    const then = await first?.(tx);
    const result = await tx.project.updateMany({ where: { id: ship.id, status: ship.status, ...where }, data });
    if (result.count === 0) return false;
    await then?.();
    await recordAudit(tx, { ...event, targetType: "project", targetId: ship.id, reason: event.reason.slice(0, 500) });
    return true;
  });
  if (!done) return error(CHANGED);
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/projects/${ship.id}`);
  return saved(message);
}

export async function setFlagship(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayFlagship(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const mark = text(formData.get("flagship")) === "1";
  if (mark === Boolean(ship.flagshipAt)) return saved("Saved.");
  return change(
    ship,
    { flagshipAt: ship.flagshipAt },
    { flagshipAt: mark ? new Date() : null, flagshipBy: mark ? actor.id : null },
    { actorId: actor.id, action: "review.flagship", reason: `${mark ? "Marked" : "Removed"} the Flagship mark on ${ship.title}.`, after: { flagship: mark, reviewer: viewer.displayName } },
    mark ? "Saved. Marked as a Flagship." : "Saved. The Flagship mark is removed.",
  );
}

export async function setSecondPassCheck(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayCheckSecondPass(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const field = text(formData.get("field"));
  if (!CHECKS.includes(field)) return error("That checklist item is not known.");
  const checked = text(formData.get("checked")) === "true";
  const next = CHECKS.filter((item) => (item === field ? checked : ship.secondPassChecks.includes(item)));
  return change(
    ship,
    { secondPassChecks: { equals: ship.secondPassChecks } },
    { secondPassChecks: next },
    { actorId: actor.id, action: "review.checklist", reason: `${checked ? "Ticked" : "Unticked"} "${field}" on ${ship.title}.`, before: { checks: ship.secondPassChecks }, after: { checks: next, reviewer: viewer.displayName } },
    "Saved.",
  );
}

export async function editSubmission(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayEditSubmission(actor, ship.facts, viewer.access.canEditSubmission);
  if (!gate.ok) return error(gate.message);

  const data: { title?: string; repoUrl?: string; demoUrl?: string; description?: string } = {};
  const title = text(formData.get("editedName")).trim();
  if (title && title !== ship.title) {
    const problem = titleProblem(title);
    if (problem) return error(problem, "editedName");
    data.title = title;
  }
  for (const [field, column, label] of [["editedRepoUrl", "repoUrl", "source link"], ["editedDemoUrl", "demoUrl", "demo link"]] as const) {
    const raw = text(formData.get(field)).trim();
    if (!raw || raw === ship[column]) continue;
    const link = checkLinkUrl(raw, label);
    if (!link.ok) return error(link.message, field);
    if (link.url && link.url !== ship[column]) data[column] = link.url;
  }
  // A textarea posts CRLF line ends; compare and store plain ones.
  const description = text(formData.get("editedDescription")).replace(/\r\n/g, "\n").trim();
  if (description && description !== (ship.description ?? "").replace(/\r\n/g, "\n").trim()) {
    if (description.length > PROJECT_DESCRIPTION_MAX) return error(`Keep the description under ${PROJECT_DESCRIPTION_MAX} characters.`, "editedDescription");
    data.description = description;
  }
  const keys = Object.keys(data) as (keyof typeof data)[];
  if (keys.length === 0) return saved("Nothing was changed.");
  return change(
    ship,
    { title: ship.title, repoUrl: ship.repoUrl, demoUrl: ship.demoUrl, description: ship.description },
    data,
    {
      actorId: actor.id,
      action: "review.edit_submission",
      reason: `Edited ${keys.join(", ")} on ${ship.title}.`,
      before: Object.fromEntries(keys.map((key) => [key, ship[key]])),
      after: { ...data, reviewer: viewer.displayName },
    },
    "Saved. The submission is updated.",
  );
}

export async function removeShipPayout(_prev: FormState, formData: FormData): Promise<FormState> {
  const { actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayRemovePayout(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const result = await db().$transaction((tx) => removeFirstPassPayout(tx, { actorId: actor.id, projectId: ship.id, reviewerId: ship.firstPassBy, reason: reason.reason }));
  if (result.kind === "none") return error("There is no pending first-pass pay on this ship.");
  if (result.kind === "already-paid") return error("That pay is already marked paid, so it can't be removed.");
  revalidatePath(`/dashboard/projects/${ship.id}`);
  return saved(`Saved.${payoutRemovalNote(result)}`);
}

export async function extendSubmission(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  if (!submissionDeadline()) return error("No submission deadline is set, so there is nothing to extend.");
  const gate = mayExtendDeadline(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const until = new Date(Date.now() + EXTENSION_HOURS * 3_600_000);
  return change(
    ship,
    { deadlineExtendedUntil: ship.deadlineExtendedUntil },
    { deadlineExtendedUntil: until },
    { actorId: actor.id, action: "review.extension", reason: reason.reason, before: { until: ship.deadlineExtendedUntil?.toISOString() ?? null }, after: { until: until.toISOString(), reviewer: viewer.displayName } },
    `Saved. The builder can ship until ${utcLabel(until)}. They have been told.`,
  );
}

// Lifts a project ban (owners only). The ship goes back where the ban found it: to the second pass when a first pass had
// recommended hours (its pending Ore is still there), else to the first pass. A ban took no Ore, so none is moved here.
export async function liftProjectBan(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  if (!actor.isOwner) return error("Only an owner can lift a project ban.");
  const team = [ship.facts.ownerId, ...ship.facts.collaboratorIds, ...ship.facts.pendingInviteIds];
  if (team.includes(actor.id)) return error("You can't lift the ban on your own project.");
  if (ship.status !== "banned") return error("This project isn't banned.");
  if (ship.facts.shelved) return error("Restore or unarchive this project first.");
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const toSecond = Boolean(ship.firstPassBy) && ship.firstPassMinutes != null;
  const status = toSecond ? "second-pass" : "submitted";
  const now = new Date();
  const result = await change(
    ship,
    { bannedAt: ship.bannedAt },
    {
      status, bannedAt: null, statusChangedAt: now, proposedBanBy: null, proposedBanReason: null, triage: null, triageBy: null, triageNote: null, triageAt: null,
      claimedBy: null, claimedAt: null, claimHeartbeatAt: null,
      ...(toSecond ? {} : { firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null }),
    },
    { actorId: actor.id, action: "review.ban_lift", reason: reason.reason, before: { status: "banned" }, after: { verdict: "ban_lifted", status, reviewer: viewer.displayName } },
    `Saved. The ban is lifted and the ship is back in the ${toSecond ? "second" : "first"} pass.`,
  );
  if (result.status === "saved") {
    await tellMany([ship.facts.ownerId, ...ship.facts.collaboratorIds], "moderation", {
      title: `The ban on ${ship.title.slice(0, 60)} was lifted`,
      body: "It is back in the review queue. Nothing to do for now.",
      href: `/dashboard/projects/${ship.id}`,
    }, `project-unban:${ship.id}:${now.getTime()}`);
  }
  return result;
}

const CLEAR_CLAIM = { claimedBy: null, claimedAt: null, claimHeartbeatAt: null } as const;
// What a review in progress has written on the project. A ship sent out of the queue starts over.
const CLEAR_REVIEW = {
  firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null,
  triage: null, triageBy: null, triageNote: null, triageAt: null, proposedBanBy: null, proposedBanReason: null, secondPassChecks: [],
};
const isWaiting = (status: unknown): boolean => typeof status === "string" && (statusesIn("waiting") as readonly string[]).includes(canonicalStatus(status));

// The owner check and the reason that archive and reject share.
async function shelveRequest(formData: FormData) {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return { ok: false as const, state: error(NOT_FOUND) };
  const gate = mayShelve(actor, ship.facts);
  if (!gate.ok) return { ok: false as const, state: error(gate.message) };
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return { ok: false as const, state: error(reason.message, "reason") };
  return { ok: true as const, viewer, actor, ship, reason: reason.reason };
}

// Pixl's archiveProject. Archived, a project is in no queue, count or public place and not on the builder's own list. No Ore
// moves and nothing is sent.
export async function setProjectArchived(_prev: FormState, formData: FormData): Promise<FormState> {
  const request = await shelveRequest(formData);
  if (!request.ok) return request.state;
  const { viewer, actor, ship, reason } = request;
  const archive = text(formData.get("archived")) === "1";
  if (archive === Boolean(ship.archivedAt)) return error(archive ? "This project is already archived." : "This project isn't archived.");
  return change(
    ship,
    { archivedAt: ship.archivedAt },
    archive ? { archivedAt: new Date(), ...(ship.status === "in-review" ? { status: "submitted" } : {}), ...CLEAR_CLAIM } : { archivedAt: null },
    { actorId: actor.id, action: archive ? "review.archive" : "review.unarchive", reason, after: { archived: archive, reviewer: viewer.displayName } },
    archive ? "Saved. The project is archived." : "Saved. The project is out of the archive.",
  );
}

// What a builder can change on an open project that a finished review step had already looked at.
const detailsOf = async (tx: Prisma.TransactionClient, id: string) =>
  tx.project.findUniqueOrThrow({ where: { id }, select: { title: true, description: true, track: true, repoUrl: true, demoUrl: true } });

type Rejected = { status?: string; reviewNote?: string | null; details?: Awaited<ReturnType<typeof detailsOf>>; entries?: string[] };

// The journal as it stood when the ship was rejected, so a deleted entry counts as a change too.
const entryIds = async (id: string) => (await db().journalEntry.findMany({ where: { projectId: id }, select: { id: true }, orderBy: { id: "asc" } })).map((row) => row.id);

// Pixl's rejectProject and unrejectProject. A rejection needs a reason, which the builder sees, and moves no Ore. The builder can
// ship the project again, which clears it and starts its review over (ship-actions.ts). Unlike Pixl, a ship that was still waiting
// for review also goes to "needs changes", so the builder can fix it first. Restoring puts such a ship back where it was, or back
// to a new first pass when the builder has changed it in between.
export async function setProjectRejected(_prev: FormState, formData: FormData): Promise<FormState> {
  const request = await shelveRequest(formData);
  if (!request.ok) return request.state;
  const { viewer, actor, ship, reason } = request;
  const reject = text(formData.get("rejected")) === "1";
  if (ship.archivedAt) return error("Unarchive this project first.");
  if (reject && ship.status === "banned") return error("A banned project can't be rejected.");
  if (reject === Boolean(ship.rejectedAt)) return error(reject ? "This project is already rejected." : "This project isn't rejected.");
  const now = new Date();
  const project = { id: ship.id, title: ship.title, ownerId: ship.owner.id };
  const opens = reject && isWaiting(ship.status);

  // What the rejection moved the ship out of, if it was waiting.
  let back: Rejected | null = null;
  let changed = false;
  if (!reject && canonicalStatus(ship.status) === "needs-changes") {
    const last = await db().auditEvent.findFirst({ where: { targetType: "project", targetId: ship.id, action: "review.reject" }, orderBy: { createdAt: "desc" }, select: { before: true } });
    const before = (last?.before ?? null) as Rejected | null;
    if (before && isWaiting(before.status)) {
      back = before;
      const [details, edited, ids] = await Promise.all([detailsOf(db(), ship.id), db().journalEntry.count({ where: { projectId: ship.id, updatedAt: { gt: ship.rejectedAt! } } }), entryIds(ship.id)]);
      // Field by field: the database does not keep a stored object's key order.
      changed = edited > 0 || (before.entries !== undefined && before.entries.join() !== ids.join()) || Object.entries(details).some(([key, value]) => before.details?.[key as keyof typeof details] !== value);
    }
  }
  // A claim was dropped with the rejection, so an open ship returns as plain submitted.
  const returnsTo = !back ? null : changed || canonicalStatus(back.status!) === "in-review" ? "submitted" : back.status!;

  const note = opens ? (await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { reviewNote: true } })).reviewNote : null;
  const before: Rejected = { status: ship.status, ...(opens ? { reviewNote: note, details: await detailsOf(db(), ship.id), entries: await entryIds(ship.id) } : {}) };
  const result = await change(
    ship,
    { rejectedAt: ship.rejectedAt, archivedAt: null },
    reject
      ? { rejectedAt: now, rejectReason: reason, rejectBy: actor.id, ...CLEAR_CLAIM, ...(opens ? { status: "needs-changes", statusChangedAt: now, reviewNote: reason } : {}) }
      : { rejectedAt: null, rejectReason: null, rejectBy: null, ...(returnsTo ? { status: returnsTo, statusChangedAt: now, reviewNote: back!.reviewNote ?? null, ...(changed ? CLEAR_REVIEW : {}) } : {}) },
    { actorId: actor.id, action: reject ? "review.reject" : "review.restore", reason, before, after: { rejected: reject, reviewer: viewer.displayName } },
    reject ? "Saved. The project is rejected and the builder was told why." : "Saved. The project is restored and the builder was told.",
    changed
      ? async (tx) => {
          // The new first pass decides every entry again.
          await clearJournalDecisions(tx, ship.id);
          const people = await lockShipCredit(tx, ship.id, [ship.owner.id]);
          return () => releasePendingFor(tx, ship, people, "Pending Ore released: the project changed while it was rejected.", now, { holdBanned: true });
        }
      : undefined,
  );
  if (result.status === "saved") await (reject ? projectRejected(project, reason, now) : projectRestored(project, now));
  return result;
}

export async function grantSelfReview(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireAccess("owner");
  const personId = text(formData.get("personId")).trim();
  // Only the people the form offers: reviewers and owners who aren't banned or set to not review.
  const person = personId ? (await listSelfReviewCandidates()).find((candidate) => candidate.id === personId) : undefined;
  if (!person) return error("Pick a reviewer.", "personId");
  const days = Number(text(formData.get("days")).trim() || SELF_REVIEW_DEFAULT_DAYS);
  if (!Number.isInteger(days) || days < 1 || days > SELF_REVIEW_MAX_DAYS) return error(`Choose 1 to ${SELF_REVIEW_MAX_DAYS} days.`, "days");
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const now = new Date();
  await grantSelfReviewException({ personId: person.id, projectId: null, reason: reason.reason, expiresAt: new Date(now.getTime() + days * 86_400_000) }, viewer.id, now);
  return saved(`Saved. ${person.displayName} can do the first pass on their own ships for ${days} day${days === 1 ? "" : "s"}.`);
}

// Ends a grant now. The row stays, so the history of who had one is kept.
export async function revokeSelfReview(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireAccess("owner");
  const id = text(formData.get("id")).trim();
  const now = new Date();
  const done = await db().$transaction(async (tx) => {
    const row = id ? await tx.selfReviewException.findUnique({ where: { id } }) : null;
    if (!row || row.expiresAt <= now) return false;
    await tx.selfReviewException.update({ where: { id }, data: { expiresAt: now } });
    await recordAudit(tx, { actorId: viewer.id, action: "self_review.revoke", targetType: "person", targetId: row.personId, reason: "Revoked a self-review exception.", before: { expiresAt: row.expiresAt.toISOString() }, after: { expiresAt: now.toISOString() } });
    return true;
  });
  return done ? saved("Saved. The exception has ended.") : error("That exception has already ended.");
}
