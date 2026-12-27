"use server";

// Server actions for the builder side of shipping. Same shape as journal-actions.ts: (previous state, FormData) -> FormState.
// A signed in, active builder is required and the owner check is part of every query. Nothing here approves anything: that is
// the review desk's job. A reviewer's fields and pending Ore are touched only to end the old review when a rejected project is
// shipped again.
// Each status change is one updateMany that also names the status it expects, so a reviewer picking the ship up at the same
// moment makes the change fail with "project state changed" instead of overwriting it. A submit reads the journal and writes the
// status under the project's journal lock (journal-lock.ts), so a journal write cannot land between the check and the submit.
// Form fields:
//   submitShip     projectId, attested ("on" when ticked), changeNote (a resubmit or an update ship)
//   unsubmitShip   projectId, confirmFinal ("yes", needed when the ship could not be submitted again)
//   requestUpdate  projectId
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FormState } from "./actions";
import { queueReviewInvite } from "./bot/channel-invites-data";
import { runDoubleDipCheck } from "./fraud/double-dip-data";
import { runFraudyForShip } from "./fraud/fraudy";
import { syncPerson } from "./hackatime/data";
import { freezeShipHours } from "./hackatime/freeze";
import { hackatimeLinkEnabled } from "./hackatime/oauth";
import { db } from "./db";
import { admissionRefusal, eligibilityRefusal } from "./eligibility-gate";
import { toShipJournal } from "./media-data";
import { pendingTracked, trackedShipJournals, writeTrackedEntries } from "./tracked-time";
import { lockProjectJournal } from "./journal-lock";
import { uploadsEnabled } from "./uploads";
import { shipSources } from "./ship-sources";
import { checkShipLinks } from "./link-check";
import { checkShip, needsChangeNote, shipsAgain, type ShipBlocker } from "./ship-gate";
import { checkProjectRecordInput } from "./project-record";
import { notifyResubmitted } from "./review-notify";
import { alertShipSubmitted } from "./team-alerts";
import { builderMove, canonicalStatus, HELD_MESSAGE } from "./ship";
import { SUBMISSIONS_CLOSED_MESSAGE, submissionDeadline, submissionsClosedFor, TAKE_BACK_FINAL_MESSAGE, takeBackIsFinal } from "./submission-deadline";
import { requireWritableViewer } from "./session";
import { clearJournalDecisions } from "./journal-decisions";
import type { Prisma } from "../generated/prisma/client";
import { NOT_ARCHIVED } from "./project-shelf";
import { lockShipCredit, releasePendingFor } from "./project-credit-data";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");
const error = (message: string, field?: string): FormState => ({ status: "error", message, field });
const NOT_FOUND = "That project was not found.";
const CHANGED = "This project changed while you were working. Reload the page and try again.";

function refresh(projectId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  revalidatePath(`/dashboard/projects/${projectId}`);
}

const FIELD_FOR_CODE: Record<string, string> = { attestation_required: "attested", change_note_required: "changeNote" };
const SHIP_FIELDS = {
  id: true,
  ownerId: true,
  title: true,
  status: true,
  description: true,
  track: true,
  repoUrl: true,
  demoUrl: true,
  isUpdate: true,
  resubmitCount: true,
  approvedMinutes: true,
  firstShippedAt: true,
  submittedAt: true,
  statusChangedAt: true,
  deadlineExtendedUntil: true,
  rejectedAt: true,
} as const;
const JOURNAL_FIELDS = { id: true, hours: true, body: true, createdAt: true, keptMinutes: true, lapseUrl: true, status: true } as const;

// A hold is not part of the review that starts over: only staff lift it (actions.ts refuses to delete a held project).
const SHIPPED_AGAIN = {
  rejectedAt: null, rejectReason: null, rejectBy: null, isUpdate: false, secondPassChecks: [],
  firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null, triage: null, triageBy: null, triageNote: null, triageAt: null,
  proposedBanBy: null, proposedBanReason: null, claimedBy: null, claimedAt: null, claimHeartbeatAt: null,
};

// Photos saved on each entry, counted in the same transaction as the journal they belong to.
async function photoCounts(tx: Prisma.TransactionClient, entryIds: string[]): Promise<Map<string, number>> {
  if (entryIds.length === 0) return new Map();
  const rows = await tx.journalMedia.groupBy({
    by: ["entryId"],
    where: { entryId: { in: entryIds }, kind: "photo", deletedAt: null },
    _count: { _all: true },
  });
  return new Map(rows.flatMap((row) => (row.entryId ? [[row.entryId, row._count._all] as const] : [])));
}

// The message for the first blocker, with a count of the rest.
function blockedState(blockers: ShipBlocker[]): FormState {
  const first = blockers[0];
  const more = blockers.length - 1;
  const message = more > 0 ? `${first.message} ${more} more ${more === 1 ? "thing needs" : "things need"} fixing.` : first.message;
  return error(message, FIELD_FOR_CODE[first.code]);
}

export async function submitShip(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const project = await db().project.findFirst({ where: { id: text(formData.get("projectId")), ownerId: viewer.id, ...NOT_ARCHIVED }, select: SHIP_FIELDS });
  if (!project) return error(NOT_FOUND);

  const again = shipsAgain(project);
  const move = builderMove(project.status, "submitted") ?? (again ? "submit" : null);
  if (!move) return error("This project can't be submitted right now. It is already with a reviewer, approved or banned.");

  const recordInput: Parameters<typeof checkProjectRecordInput>[0] = {};
  if (formData.has("capabilityStatement")) recordInput.capabilityStatement = formData.get("capabilityStatement");
  if (formData.get("aiDeclarationPresent") === "1") {
    recordInput.aiUseCategories = formData.getAll("aiUseCategories");
    recordInput.aiEstimatedPercent = formData.get("aiEstimatedPercent");
    recordInput.aiGeneratedDescription = formData.get("aiGeneratedDescription");
  }
  const record = checkProjectRecordInput(recordInput);
  if (!record.ok) return error(record.message, record.field);

  const now = new Date();
  // Off unless a deadline is configured (submission-deadline.ts). Checked again inside the transaction.
  const deadline = submissionDeadline();
  if (submissionsClosedFor({ ...project, status: canonicalStatus(project.status) }, now, deadline)) return error(SUBMISSIONS_CLOSED_MESSAGE);
  const changeNote = text(formData.get("changeNote"));
  // The frozen copy taken below should hold today's time. A failed sync leaves the last one, and never blocks the submit.
  const team = hackatimeLinkEnabled() ? await db().projectCollaborator.findMany({ where: { projectId: project.id, status: "accepted" }, select: { personId: true } }) : [];
  if (hackatimeLinkEnabled()) await Promise.allSettled([viewer.id, ...team.map((c) => c.personId)].map((id) => syncPerson(id, now)));
  // The README and the account checks wait on other services, so they run before the journal lock is taken.
  const sources = await shipSources(project);
  // Only at submit, never on page views. Off in tests, whose addresses are made up.
  const links = process.env.LOADOUT_LINK_CHECK === "off" || process.env.NODE_ENV === "test" ? undefined : await checkShipLinks(project);
  const eligibility = await eligibilityRefusal(viewer);
  const uploadsOn = uploadsEnabled();
  const attested = text(formData.get("attested")) === "on";

  const submitted = await db().$transaction(async (tx) => {
    // Shipping a rejected project again moves its pending Ore below, so its people are locked first, as every credit path does.
    const people = again ? await lockShipCredit(tx, project.id, [viewer.id]) : [];
    // The lock comes before the journal is read: a journal write that is already under it commits first and is checked, and a later
    // one waits and then finds the project submitted.
    await lockProjectJournal(tx, project.id);
    const current = await tx.project.findFirst({ where: { id: project.id, ownerId: viewer.id, status: project.status, rejectedAt: project.rejectedAt, ...NOT_ARCHIVED }, select: SHIP_FIELDS });
    if (!current) return { ok: false as const, state: error(CHANGED) };
    // README text was fetched before the transaction. If the source link changed meanwhile, that text no longer belongs to this project.
    if (current.repoUrl !== project.repoUrl || current.demoUrl !== project.demoUrl) return { ok: false as const, state: error(CHANGED) };
    if (submissionsClosedFor({ ...current, status: canonicalStatus(current.status) }, now, deadline)) return { ok: false as const, state: error(SUBMISSIONS_CLOSED_MESSAGE) };
    const entries = await tx.journalEntry.findMany({
      where: { projectId: current.id, author: { bannedAt: null }, tracked: false },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: JOURNAL_FIELDS,
    });
    const photos = await photoCounts(tx, entries.map((entry) => entry.id));
    // Hackatime time counts, with the journals on top (tracked-time.ts).
    const tracked = await pendingTracked(tx, { id: current.id, ownerId: viewer.id, track: current.track }, now);
    const check = checkShip(current, [...entries.map((entry) => toShipJournal(entry, photos.get(entry.id) ?? 0)), ...trackedShipJournals(tracked)], now, {
      uploadsOn,
      eligibilityRefusal: eligibility,
      ...sources,
      links,
      // Read again under the lock: removing a cover takes it too, so one cannot disappear between the check and the submit.
      ...(uploadsOn ? { hasCover: Boolean(await tx.journalMedia.findFirst({ where: { projectId: current.id, kind: "cover", deletedAt: null }, select: { id: true } })) } : {}),
      attested,
      changeNote,
      priorApprovedMinutes: current.approvedMinutes,
    });
    if (!check.ok) return { ok: false as const, state: blockedState(check.blockers) };

    const noted = needsChangeNote({ ...current, status: canonicalStatus(current.status) });
    const result = await tx.project.updateMany({
      where: { id: current.id, ownerId: viewer.id, status: current.status, rejectedAt: current.rejectedAt, ...NOT_ARCHIVED },
      data: {
        // Shipping again ends a rejection, and whatever review the rejection interrupted starts over.
        ...(again ? SHIPPED_AGAIN : {}),
        // A resubmission keeps the note that asked for the changes, so taking it back lists them again.
        ...(again && move !== "resubmit" ? { reviewNote: null } : {}),
        revertedAt: null,
        status: "submitted",
        submittedAt: now,
        statusChangedAt: now,
        ...record.input,
        // reshippedAt marks a resubmission for as long as it is out: the reviewer's reservation, and what "take it back" restores.
        ...(move === "resubmit" ? { resubmitCount: { increment: 1 }, reshippedAt: now } : { reshippedAt: null }),
        ...(current.firstShippedAt ? {} : { firstShippedAt: now }),
        changeNote: noted ? changeNote.replace(/\s+/g, " ").trim() : null,
      },
    });
    if (result.count === 0) return { ok: false as const, state: error(CHANGED) };
    const members = await tx.projectCollaborator.findMany({ where: { projectId: current.id, status: "accepted" }, select: { personId: true } });
    await freezeShipHours(tx, current.id, [viewer.id, ...members.map((c) => c.personId)], now);
    // The rejected review may have left Ore pending from its first pass. The new first pass writes its own.
    if (again) await releasePendingFor(tx, project, people, "Pending Ore released: the rejected project was shipped again.", now, { holdBanned: true });
    // A new ship is a new review: the last one's journal decisions go.
    await clearJournalDecisions(tx, current.id);
    await writeTrackedEntries(tx, current.id, tracked);
    return { ok: true as const };
  });
  if (!submitted.ok) return submitted.state;
  // The review channel invite, once per person (after the first shipped project). Never fails the submit.
  await queueReviewInvite(viewer.id);
  // The team's review channel, when switched on (team-alerts.ts). Never fails the submit.
  await alertShipSubmitted(project.id, move, now);
  // The reviewer who asked for changes hears the ship is back, if they asked to. Never fails the submit.
  if (move === "resubmit") await notifyResubmitted(project.id);
  // Double-dip evidence (lib/platform/fraud): compare the links with earlier credited work and leave a FraudCheck row for the desk.
  // It runs after the response so the archive lookup never makes the builder wait, and a failure here never fails the submit.
  try {
    after(() => runDoubleDipCheck(project.id));
    // Asked now, so the time split describes what was submitted.
    after(() => runFraudyForShip(project.id));
  } catch {
    // after() outside a request scope throws; the check is evidence only, so the submit stands.
  }
  refresh(project.id);
  return { status: "saved", message: "Submitted. A reviewer will pick it up." };
}

// When the changes a resubmission answers were asked for: the last "needs changes" verdict in the audit log.
async function changesAskedAt(projectId: string): Promise<Date | null> {
  const verdict = await db().auditEvent.findFirst({
    where: { targetType: "project", targetId: projectId, action: "review.verdict", after: { path: ["verdict"], equals: "needs_changes" } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return verdict?.createdAt ?? null;
}

// Take a ship back. Only while it is plain submitted: once a reviewer has it, it is theirs until they decide. A first submission
// goes back to a draft. A resubmission goes back to "needs changes", so the reviewer's note stays and the resubmit window still
// counts from when the changes were asked (submission-deadline.ts).
export async function unsubmitShip(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const projectId = text(formData.get("projectId"));
  const project = await db().project.findFirst({ where: { id: projectId, ownerId: viewer.id, ...NOT_ARCHIVED }, select: { id: true, status: true, heldAt: true, reshippedAt: true, deadlineExtendedUntil: true } });
  if (!project) return error(NOT_FOUND);
  if (project.heldAt) return error(HELD_MESSAGE);
  if (builderMove(project.status, "draft") !== "unsubmit") return error("A reviewer already has this project, so it can't be taken back.");
  // Asked here too, so a page loaded before the deadline can't take a ship back for good unannounced.
  if (takeBackIsFinal(project, new Date(), submissionDeadline()) && formData.get("confirmFinal") !== "yes") return error(TAKE_BACK_FINAL_MESSAGE, "confirmFinal");

  const askedAt = project.reshippedAt ? ((await changesAskedAt(project.id)) ?? project.reshippedAt) : null;
  // heldAt is part of the write, so a hold placed since the read still stops it.
  const result = await db().project.updateMany({
    where: { id: project.id, ownerId: viewer.id, status: "submitted", heldAt: null, reshippedAt: project.reshippedAt, ...NOT_ARCHIVED },
    data: {
      submittedAt: null,
      ...(askedAt
        ? { status: "needs-changes", statusChangedAt: askedAt, reshippedAt: null, resubmitCount: { decrement: 1 } }
        : { status: "draft", statusChangedAt: new Date() }),
    },
  });
  if (result.count === 0) {
    const held = await db().project.count({ where: { id: project.id, heldAt: { not: null } } });
    return error(held ? HELD_MESSAGE : "A reviewer already has this project, so it can't be taken back.");
  }
  refresh(project.id);
  return { status: "saved", message: askedAt ? "Taken back. The changes the reviewer asked for are listed again." : "Taken back. The project is a draft again." };
}

// An approved project opens again as a draft for an update ship. The earlier approval stays banked (see `updateShipCredit` in review-rules.ts).
export async function requestUpdate(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const projectId = text(formData.get("projectId"));
  const project = await db().project.findFirst({ where: { id: projectId, ownerId: viewer.id, ...NOT_ARCHIVED }, select: { id: true, status: true } });
  if (!project) return error(NOT_FOUND);
  if (builderMove(project.status, "draft") !== "update") return error("Only an approved project can be opened for an update.");

  const result = await db().project.updateMany({
    where: { id: project.id, ownerId: viewer.id, status: "approved", ...NOT_ARCHIVED },
    data: { status: "draft", isUpdate: true, statusChangedAt: new Date(), changeNote: null },
  });
  if (result.count === 0) return error(CHANGED);
  refresh(project.id);
  return { status: "saved", message: "Update opened. Make your changes, then ship again with a note on what changed." };
}
