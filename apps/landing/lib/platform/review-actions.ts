"use server";

// The review desk's server actions, against the database. Same shape as ship-actions.ts: (previous state, FormData) -> FormState.
// Every action: a signed in reviewer (requireAccess), the ship loaded fresh, the gate from review-decisions.ts (Pixl's
// authorizeProjectAction and verdict gates), then ONE transaction that changes the status and writes the ledger and the audit row
// together. The status change is an updateMany that names the status it expects; when it matches nothing the transaction is
// thrown away (so a ledger row never survives a lost race) and the reviewer sees "changed while you were working".
// Form fields: `ship` (the number the desk shows) or `projectId` (the id), plus what each action lists below.
//   claimShip / pickUpShip       ship
//   releaseClaim                 ship
//   heartbeat                    ship, awayMinutes (5 or more releases the claim)
//   decideJournal                ship, journalId (or journalSeq), action (approve-all | partial | clarify | reject), keptMinutes or hours, reason
//   sendBackShip / unshipProject also take voidPayout ("on": remove the first-pass reviewer's pending pay, payout-removal.ts)
//   skipFraudScore               ship reason (fraud-review to second-pass with no score; an owner any time, a final reviewer only while approvesWithoutFraudScore)
//   reviewVerdict                ship, verdict (approved | needs_changes | ban), note, reasonCode, auditNote, repoOpened ...,
//                                revealName and notifyOnResubmit ("1" when ticked; review-notify.ts sends what they ask for)
//   placeHold / releaseHold      ship, reason
//   correctApprovedHours         ship, hours_<personId> (that person's new total; blank leaves them alone), reason. A ship only its
//                                builder wrote on may send just hours.
//   unshipProject                ship, reason
//   addReviewNote                ship, body
import { payFor, type PayKind, type PayStage } from "./pay-settings";
import { loadPaySettings, settleShipPay } from "./pay-settings-data";
import { revalidatePath } from "next/cache";
import { parseAuditNote } from "@/reviewer-dash/lib/auditNote";
import type { Prisma } from "../generated/prisma/client";
import type { FormState } from "./actions";
import { checkReason, recordAudit } from "./audit";
import { noteFolder, processImage, removeImage, saveImage, UploadError } from "./media-store";
import { NOTE_IMAGE_MAX_BYTES, uploadsEnabled } from "./uploads";
import { db } from "./db";
import { ensureShareLink } from "./journal-share-data";
import { LIVE_PROJECT } from "./project-shelf";
import { checkLedgerEntry, clawbackPlan } from "./ledger";
import { bannedAmong, creditHolders, heldByPerson, lockPeople, releasePendingFor } from "./project-credit-data";
import { eraBaseForApproval } from "./era-points";
import { eraConfigFromEnvironment } from "./era-points-data";
import { PARKED_STATUS } from "./review";
import { firstPassPassed, hoursCorrected, payoutRemoved, projectBanned, projectSentBack, projectUnshipped, reviewerPaid } from "./notices";
import { notifyVerdict } from "./review-notify";
import { announceApproval, announcesVerdict } from "./review-posts";
import { loadDeskShip, minutesOf, type DeskShip } from "./review-data";
import {
  mayAddNote,
  mayClaim,
  mayCorrect,
  mayDecideJournal,
  mayGiveVerdict,
  mayHold,
  mayRelease,
  mayRerunEvidence,
  mayShelve,
  RERUN_GAP_MINUTES,
  maySendBack,
  maySkipFraudScore,
  mayUnship,
  authorizeShip,
  NOTE_STATUSES,
  reasonCodeOf,
  stageOf,
  type ReviewActor,
  type VerdictKind,
} from "./review-decisions";
import { FIT_GATE_OUTCOMES, parseFitGateOutcome } from "./fit-gate";
import {
  assignmentWindow,
  CLAIM_AWAY_RELEASE_MINUTES,
  CLAIM_LOCK_MINUTES,
  CLAIM_MAX_MINUTES,
  cleanNote,
  cleanSeconds,
  correctionDelta,
  creditFor,
  journalDecision,
  keptTotal,
  tenthsOfHour,
  turnedNineteenSinceShipping,
  unshipFrom,
  updateShipCredit,
  validateAuditSections,
  verdictEffect,
  type AuditSections,
  type JournalActionKind,
  type JournalForVerdict,
} from "./review-rules";
import { requireAccess } from "./session";
import { runDoubleDipCheck } from "./fraud/double-dip-data";
import { precheckOne } from "./fraud/precheck-data";
import { evidenceFlags } from "./fraud/evidence-flags";
import { flagInputFor } from "./fraud/evidence-flags-data";
import { sendOnApproval } from "./airtable-submit";
import { approvesWithoutFraudScore } from "./fraud/config";
import { FRAUD_SKIP_ACTION, noFraudScore, SCORE_NOT_RUN, SKIP_REASON } from "./fraud/no-score";
import { syncPerson } from "./hackatime/data";
import { payoutRemovalNote, removeFirstPassPayout, type PayoutRemoval } from "./payout-removal";
import { actorFor } from "./self-review";
import { resubmitNotice, submissionDeadline } from "./submission-deadline";
import { allocateOre, capAuthorMinutes, PERSON_CUT_REASON, correctionPay, creditedByPerson, creditEntries, teamApprovalPay, totalCut } from "./team-credit";
import { fieldsForTrack, readFieldAnswers } from "./review-fields";
import { listReviewFields } from "./review-fields-data";
import { clearJournalDecisions } from "./journal-decisions";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");
const error = (message: string, field?: string): FormState => ({ status: "error", message, field });
const NOT_FOUND = "That project was not found.";
const CHANGED = "This project changed while you were working. Reload the page and try again.";
const NOTE_MAX = 1000;

class Race extends Error {}

// "1 new hour", "2.5 new hours".
function hoursCount(minutes: number, what: string): string {
  const hours = hoursText(minutes);
  return `${hours} ${what} ${String(hours) === "1" ? "hour" : "hours"}`;
}

type Tx = Prisma.TransactionClient;

async function context() {
  const viewer = await requireAccess("reviewer");
  const actor: ReviewActor = {
    id: viewer.id,
    isOwner: viewer.access.isOwner,
    isReviewer: viewer.access.isReviewer,
    canSecondPass: viewer.access.canSecondPass,
    reviewQueues: viewer.access.reviewQueues,
    canOpenFullQueue: viewer.access.canOpenFullQueue,
  };
  return { viewer, actor };
}

async function shipFrom(formData: FormData): Promise<DeskShip | null> {
  // `ship` or `projectId`: a number is the desk number (Project.seq), anything else is the project id.
  const raw = (text(formData.get("ship")) || text(formData.get("projectId"))).trim();
  if (/^\d+$/.test(raw)) {
    const seq = Number(raw);
    return Number.isSafeInteger(seq) && seq > 0 ? loadDeskShip({ seq }) : null;
  }
  return raw ? loadDeskShip({ id: raw }) : null;
}

// Stage 0 is an independent reviewer record. It does not advance the project, decide hours, or write rewards.
export async function recordFitGateOutcome(_prev: FormState, formData: FormData): Promise<FormState> {
  const { actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const actor = await actorFor(staff, ship.facts);

  const access = authorizeShip(actor, ship.facts);
  if (!access.ok) return error(access.message);
  if (ship.facts.heldAt) return error("This project is on hold.");
  if (ship.status !== "submitted" && ship.status !== "in-review") return error("The Fit Gate is recorded before hour review and scoring.");
  // The same claim and reservation rules as taking the ship: not while another reviewer holds it or it is reserved for them.
  const now = new Date();
  const gate = mayClaim(actor, ship.facts, now);
  if (!gate.ok) return error(gate.message);

  const outcome = parseFitGateOutcome(formData.get("outcome"));
  if (!outcome) return error("Choose one of the four LOADOUT Fit Gate outcomes.", "outcome");

  const label = FIT_GATE_OUTCOMES.find((item) => item.value === outcome)?.label ?? outcome;
  return run(async () => {
    await db().$transaction(async (tx) => {
      const changed = await tx.project.updateMany({
        where: {
          id: ship.id,
          status: ship.status,
          ...LIVE_PROJECT,
          claimedBy: ship.facts.claimedBy,
          assignedTo: ship.assignedTo,
          reshippedAt: ship.reshippedAt,
          fitGateOutcome: ship.fitGateOutcome,
          fitGateAt: ship.fitGateAt,
        },
        data: { fitGateOutcome: outcome, fitGateAt: now },
      });
      must(changed);
      await audit(tx, {
        actorId: actor.id,
        action: "review.fit_gate",
        ship,
        reason: `Stage 0 LOADOUT Fit Gate: ${label}.`,
        before: { fitGateOutcome: ship.fitGateOutcome, fitGateAt: ship.fitGateAt?.toISOString() ?? null },
        after: { fitGateOutcome: outcome, fitGateAt: now.toISOString() },
      });
    });
    refresh(ship);
    return { status: "saved", message: `Fit Gate outcome saved: ${label}.` };
  });
}

function refresh(ship: Pick<DeskShip, "id">) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  revalidatePath(`/dashboard/projects/${ship.id}`);
}

// The Person rows of everyone whose Ore a ship's review can move: the builder, every journal author (a teammate removed from the
// project is still paid for approved work) and everyone already holding hour credit for it. Locked first, in id order, before
// any project row or ledger write, the same order every path uses (project-credit-data.ts lockPeople). placeOrder takes the same
// lock, so a balance read and the ledger write that follows it cannot interleave with a spend. Returns the ids in that order.
async function lockShipPeople(tx: Tx, ship: Pick<DeskShip, "id" | "owner" | "journals">): Promise<string[]> {
  return lockPeople(tx, [ship.owner.id, ...ship.journals.map((entry) => entry.authorId), ...(await creditHolders(tx, ship.id))]);
}

// A guarded write that throws when it matched nothing, so the surrounding transaction rolls back.
function must(result: { count: number }): void {
  if (result.count === 0) throw new Race();
}

// A ban freezes a person's Ore (plans/ROADMAP.md, bans): nothing may confirm, pay or claw back hour credit
// for a banned person. Thrown inside the transaction, after the Person locks, so a ban that landed after the gate read still stops the write.
class Frozen extends Error {}
async function refuseIfFrozen(tx: Tx, ship: Pick<DeskShip, "owner">, ids: Iterable<string>, waiting: string): Promise<void> {
  const banned = await bannedAmong(tx, ids);
  if (banned.length === 0) return;
  const who = banned.includes(ship.owner.id) ? "The builder is" : banned.length === 1 ? "A teammate on this ship is" : "Teammates on this ship are";
  throw new Frozen(`${who} banned, so their Ore is frozen. ${waiting}`);
}

async function run(work: () => Promise<FormState>): Promise<FormState> {
  try {
    return await work();
  } catch (caught) {
    if (caught instanceof Race) return error(CHANGED);
    if (caught instanceof Frozen) return error(caught.message);
    throw caught;
  }
}

async function ledgerRow(tx: Tx, input: { personId: string; projectId: string; amountOre: number; status: "pending" | "confirmed"; kind: "approved_hours" | "adjustment"; reason: string; now: Date }) {
  const checked = checkLedgerEntry({ amountOre: input.amountOre, status: input.status, kind: input.kind, reason: input.reason.slice(0, 200) });
  if (!checked.ok) throw new Error(checked.message);
  await tx.ledgerEntry.create({
    data: { personId: input.personId, projectId: input.projectId, amountOre: checked.entry.amountOre, status: checked.entry.status, kind: checked.entry.kind, reason: checked.entry.reason, confirmedAt: input.status === "confirmed" ? input.now : null },
  });
}

// The pending Ore a ship holds is reversed for each person (never edited: the ledger is append-only) when the ship leaves the
// pipeline or its first-pass cycle starts over. A banned person's pending Ore is held, not reversed: a ban freezes Ore
// (plans/ROADMAP.md, bans). people: the ids lockShipPeople locked.
async function releasePending(tx: Tx, ship: Pick<DeskShip, "id" | "title">, people: readonly string[], why: string, now: Date): Promise<number> {
  return releasePendingFor(tx, ship, people, why, now, { holdBanned: true });
}

// One ReviewPayout row for the reviewer who gave a verdict, at the rate and bonus the owners have set for that pass
// (pay-settings.ts). Written in the verdict's own transaction, so a verdict that loses its race pays nothing.
async function reviewerPay(tx: Tx, reviewerId: string, ship: Pick<DeskShip, "id" | "title">, kind: PayKind, stage: PayStage): Promise<void> {
  const amountOre = payFor(await loadPaySettings(tx), kind, stage, new Date());
  await tx.reviewPayout.create({ data: { reviewerId, projectId: ship.id, kind, amountOre: Math.floor(amountOre), amountTenths: Math.round(amountOre * 10), status: "pending" } });
  if (kind !== "first-pass-approve") await settleShipPay(tx, ship.id, ship.title, new Date());
}

// Minutes as hours to one decimal ("1.7"), the same 0.1 hour rounding the Ore uses, for reasons and notes.
const hoursText = (minutes: number): string => String(tenthsOfHour(minutes) / 10);

const CLEAR_CLAIM = { claimedBy: null, claimedAt: null, claimHeartbeatAt: null } as const;

// Journal decisions in the shape the rules take. An entry approved in an earlier cycle keeps what it was credited.
function forVerdict(ship: DeskShip): JournalForVerdict[] {
  return ship.journals.map((entry) => {
    if (entry.status === "approved" && !entry.reviewAction) return { minutes: entry.minutes, action: "approve-all" as const };
    return { minutes: entry.minutes, action: (entry.reviewAction as JournalActionKind | null) ?? undefined, keptMinutes: entry.keptMinutes ?? undefined };
  });
}

async function audit(tx: Tx, input: { actorId: string; action: string; ship: DeskShip; reason: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue }) {
  await recordAudit(tx, { actorId: input.actorId, action: input.action, targetType: "project", targetId: input.ship.id, reason: input.reason.slice(0, 500) || "(no note)", before: input.before, after: input.after });
}

// ---- Claims ----

const MAX_ACTIVE_CLAIMS = 10;

// One reviewer cannot park a claim on every ship in the queue. Only live claims count; a heartbeat that keeps refreshing one
// ship must not hide the fact that the reviewer is already holding nine others.
async function activeClaimCount(reviewerId: string, now: Date, excludeShipId: string): Promise<number> {
  const cutoff = new Date(now.getTime() - CLAIM_LOCK_MINUTES * 60_000);
  return db().project.count({
    where: {
      id: { not: excludeShipId },
      claimedBy: reviewerId,
      claimedAt: { gt: new Date(now.getTime() - CLAIM_MAX_MINUTES * 60_000) },
      OR: [{ claimHeartbeatAt: { gte: cutoff } }, { claimHeartbeatAt: null, claimedAt: { gte: cutoff } }],
    },
  });
}

async function claimCapRefusal(actorId: string, shipId: string, now: Date): Promise<string | null> {
  const held = await activeClaimCount(actorId, now, shipId);
  return held >= MAX_ACTIVE_CLAIMS ? `You are already reviewing ${MAX_ACTIVE_CLAIMS} ships. Finish or release one before taking another.` : null;
}

// Claim a ship. A queue ship is picked up (submitted -> in-review) in the same step.
export async function claimShip(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const now = new Date();
  const actor = await actorFor(staff, ship.facts, now);
  const gate = mayClaim(actor, ship.facts, now);
  if (!gate.ok) return error(gate.message);
  const cap = await claimCapRefusal(actor.id, ship.id, now);
  if (cap) return error(cap);
  if (gate.value.stage === "queue") return pickUp(viewer, ship, now);
  return run(async () => {
    const cutoff = new Date(now.getTime() - CLAIM_LOCK_MINUTES * 60_000);
    await db().$transaction(async (tx) => {
      // The assignment columns from the ship the gate read must still match: a ship reserved for another reviewer after that
      // read cannot be claimed here. The same guard is used by pickUp and heartbeat.
      const result = await tx.project.updateMany({
        where: {
          id: ship.id, status: ship.status, heldAt: null, ...LIVE_PROJECT,
          assignedTo: ship.assignedTo, reshippedAt: ship.reshippedAt,
          OR: [{ claimedBy: null }, { claimedBy: actor.id }, { claimedAt: null }, { claimedAt: { lte: new Date(now.getTime() - CLAIM_MAX_MINUTES * 60_000) } }, { claimHeartbeatAt: { lt: cutoff } }, { claimHeartbeatAt: null, claimedAt: { lt: cutoff } }],
        },
        data: { claimedBy: actor.id, claimedAt: now, claimHeartbeatAt: now },
      });
      must(result);
      await audit(tx, { actorId: actor.id, action: "review.claim", ship, reason: `Claimed ${ship.title}.`, before: { claimedBy: ship.facts.claimedBy }, after: { claimedBy: actor.id, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. You have this ship for 30 minutes." };
  });
}

// submitted -> in-review, one updateMany guarded by the status. Decisions on journal entries stay: a ship that went back to the queue
// only because a claim ran out is the same review (journal-decisions.ts says when they are cleared).
export async function pickUpShip(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const now = new Date();
  const actor = await actorFor(staff, ship.facts, now);
  const gate = mayClaim(actor, ship.facts, now);
  if (!gate.ok) return error(gate.message);
  const cap = await claimCapRefusal(actor.id, ship.id, now);
  if (cap) return error(cap);
  if (gate.value.stage !== "queue") return error("This project was already picked up.");
  return pickUp(viewer, ship, now);
}

async function pickUp(reviewer: { id: string; displayName: string }, ship: DeskShip, now: Date): Promise<FormState> {
  return run(async () => {
    await db().$transaction(async (tx) => {
      // Any pending Ore below is reversed for each person, so their rows are locked first, as every credit path does.
      const people = await lockShipPeople(tx, ship);
      must(
        await tx.project.updateMany({
          // The assignment a re-ship earned is part of the guard: if it changed after the gate read, this write matches nothing.
          where: { id: ship.id, status: "submitted", heldAt: null, ...LIVE_PROJECT, assignedTo: ship.assignedTo, reshippedAt: ship.reshippedAt },
          data: { status: "in-review", statusChangedAt: now, claimedBy: reviewer.id, claimedAt: now, claimHeartbeatAt: now, firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null, triage: null, triageBy: null, triageNote: null, triageAt: null, proposedBanBy: null, proposedBanReason: null, secondPassChecks: [] },
        }),
      );
      // The fresh cycle clears the first-pass recommendation, so any pending Ore left from an earlier one goes with it.
      await releasePending(tx, ship, people, "Pending Ore released: the review started again.", now);
      await audit(tx, { actorId: reviewer.id, action: "review.pickup", ship, reason: `Picked up ${ship.title}.`, before: { status: "submitted" }, after: { status: "in-review", claimedBy: reviewer.id, reviewer: reviewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. You picked this ship up and have it for 30 minutes." };
  });
}

export async function releaseClaim(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  return run(async () => {
    await db().$transaction(async (tx) => {
      // A first-pass ship nobody has decided goes back to the queue; a second-pass ship simply loses its lock.
      // The ship leaves first-pass review, so a pending row (there should be none: it is written only when the ship goes to the second
      // pass) is reversed with it. A ship in the second pass keeps its pending Ore: it is still waiting for the final verdict.
      const now = new Date();
      const people = await lockShipPeople(tx, ship);
      const requeued = await tx.project.updateMany({ where: { id: ship.id, status: "in-review", claimedBy: actor.id }, data: { status: "submitted", statusChangedAt: now, ...CLEAR_CLAIM } });
      if (requeued.count > 0) await releasePending(tx, ship, people, "Pending Ore released: the ship went back to the queue.", now);
      const unlocked = await tx.project.updateMany({ where: { id: ship.id, status: "second-pass", claimedBy: actor.id }, data: CLEAR_CLAIM });
      if (requeued.count > 0 || unlocked.count > 0) await audit(tx, { actorId: actor.id, action: "review.release_claim", ship, reason: `Released ${ship.title}.`, before: { claimedBy: actor.id, status: ship.status }, after: { released: true, requeued: requeued.count > 0, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. You gave this ship up." };
  });
}

// Keeps the claim alive. A reviewer who has been away 5 minutes or more gives it up.
export async function heartbeat(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const away = Number(text(formData.get("awayMinutes")) || 0);
  if (Number.isFinite(away) && away >= CLAIM_AWAY_RELEASE_MINUTES) return releaseClaim({ status: "idle" }, formData);
  const now = new Date();
  const cutoff = new Date(now.getTime() - CLAIM_LOCK_MINUTES * 60_000);
  const deadline = new Date(now.getTime() - CLAIM_MAX_MINUTES * 60_000);
  return run(async () => {
    const ok = await db().$transaction(async (tx) => {
      // Same assignment guard as a claim: a re-ship that changed the reservation after the ship was read cannot be kept alive.
      // claimedAt is also bounded so repeated heartbeats cannot hold one ship forever.
      const result = await tx.project.updateMany({
        where: { id: ship.id, ...LIVE_PROJECT, claimedBy: actor.id, claimHeartbeatAt: { gte: cutoff }, claimedAt: { gte: deadline }, assignedTo: ship.assignedTo, reshippedAt: ship.reshippedAt },
        data: { claimHeartbeatAt: now },
      });
      if (result.count === 0) return false;
      await audit(tx, { actorId: actor.id, action: "review.heartbeat", ship, reason: `Heartbeat for ${ship.title}.`, after: { claimHeartbeatAt: now.toISOString(), reviewer: viewer.displayName } });
      return true;
    });
    if (!ok) return error("Your claim has lapsed. Reclaim this ship to keep reviewing.");
    refresh(ship);
    return { status: "saved", message: "Saved." };
  });
}

// ---- Journal decisions ----

export async function decideJournal(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const actor = await actorFor(staff, ship.facts);
  const gate = mayDecideJournal(actor, ship.facts, new Date());
  if (!gate.ok) return error(gate.message);
  const journalId = text(formData.get("journalId")).trim();
  const journalSeq = Number(text(formData.get("journalSeq")).trim());
  const entry = ship.journals.find((item) => (journalId ? item.id === journalId : item.seq === journalSeq));
  if (!entry) return error("That journal entry was not found on this project.");
  if (entry.status === "approved") return error("This entry was approved in an earlier review, so it can't change.");
  const keptRaw = text(formData.get("keptMinutes")).trim();
  const hoursRaw = text(formData.get("hours")).trim();
  const kept = keptRaw !== "" ? Number(keptRaw) : hoursRaw !== "" ? minutesOf(Number(hoursRaw)) : undefined;
  // The desk's credit box sends hours only: all of it approves, none of it rejects as unverifiable, anything between is a part.
  let action = text(formData.get("action")) as JournalActionKind;
  if (!action && kept !== undefined && Number.isFinite(kept)) action = kept >= entry.minutes ? "approve-all" : kept <= 0 ? "reject" : "partial";
  const decision = journalDecision({ minutes: entry.minutes }, action, kept);
  if (!decision.ok) return error(decision.message, "hours");
  const reason = text(formData.get("reason")).replace(/\s+/g, " ").trim().slice(0, 500);
  if ((action === "reject" || (action === "partial" && decision.value.keptMinutes < entry.minutes) || action === "clarify") && !reason) {
    return error(action === "clarify" ? "Say what you need the builder to clarify." : "Explain why the hours were lowered.", "reason");
  }
  const cut = decision.value.keptMinutes < entry.minutes;
  return run(async () => {
    await db().$transaction(async (tx) => {
      must(
        await tx.journalEntry.updateMany({
          where: { id: entry.id, projectId: ship.id, status: { not: "approved" }, project: { status: ship.status, claimedBy: actor.id, heldAt: null, ...LIVE_PROJECT } },
          data: { reviewAction: action, keptMinutes: decision.value.keptMinutes, reviewReason: cut || action === "clarify" ? reason : null },
        }),
      );
      await audit(tx, {
        actorId: actor.id,
        action: "review.journal",
        ship,
        reason: reason || `Journal ${entry.seq}: ${action}, ${decision.value.keptMinutes} minutes kept.`,
        before: { journalSeq: entry.seq, reviewAction: entry.reviewAction, keptMinutes: entry.keptMinutes },
        after: { journalSeq: entry.seq, reviewAction: action, keptMinutes: decision.value.keptMinutes, reviewer: viewer.displayName },
      });
    });
    refresh(ship);
    return { status: "saved", message: "Saved." };
  });
}

// ---- Verdicts ----

function verdictKindOf(raw: string): VerdictKind | null {
  if (raw === "approved" || raw === "approve") return "approve";
  if (raw === "needs_changes" || raw === "needs-changes") return "needs_changes";
  if (raw === "ban" || raw === "banned") return "banned";
  return null;
}

// The desk's "Credited hours" box, as minutes. Empty: credit what the journals keep (null). The box shows hours to a tenth, so a
// value at or above the journals' total rounded to a tenth is the whole claim, not a request for more.
function creditedMinutesOf(raw: FormDataEntryValue | null, journalMinutes: number): { ok: true; value: number | null } | { ok: false; message: string } {
  const value = text(raw).trim();
  if (value === "") return { ok: true, value: null };
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0) return { ok: false, message: "Credited hours must be a number of 0 or more." };
  const tenths = Math.round(hours * 10);
  if (tenths >= tenthsOfHour(journalMinutes)) return { ok: true, value: null };
  return { ok: true, value: Math.min(journalMinutes, tenths * 6) };
}

// What an entry keeps now: an untouched entry all of its minutes, a decided one what its decision keeps.
function keptNow(entry: DeskShip["journals"][number]): number {
  if (!entry.reviewAction) return Math.max(0, entry.minutes);
  const decided = journalDecision({ minutes: entry.minutes }, entry.reviewAction as JournalActionKind, entry.keptMinutes ?? undefined);
  return decided.ok ? decided.value.keptMinutes : 0;
}

// Per-person hours on a team ship: the form's "personHours:<person id>" boxes, one per author of this cycle's entries. Each is that
// person's hours to credit, at most what their entries held before any earlier box cut them, so a later pass can lower or raise
// them again. The cuts become decisions on their entries (capAuthorMinutes), so the split and a later update ship read them.
// Returns the new kept minutes of every entry that changes, per entry seq.
function personCaps(formData: FormData, fresh: readonly DeskShip["journals"][number][]): { ok: true; value: Map<number, number> } | { ok: false; message: string } {
  const entries = fresh.map((entry) => {
    const now = keptNow(entry);
    return { seq: entry.seq, authorId: entry.authorId, now, keptMinutes: entry.reviewReason === PERSON_CUT_REASON ? Math.max(0, entry.minutes) : now };
  });
  const authors = new Set(entries.filter((entry) => entry.keptMinutes > 0).map((entry) => entry.authorId));
  const out = new Map<number, number>();
  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("personHours:")) continue;
    const authorId = key.slice("personHours:".length);
    const value = text(raw).trim();
    if (value === "" || !authors.has(authorId)) continue;
    const hours = Number(value);
    if (!Number.isFinite(hours) || hours < 0) return { ok: false, message: "Each person's hours must be a number of 0 or more." };
    const own = entries.filter((entry) => entry.authorId === authorId);
    // The box is prefilled to a tenth of an hour, so the figure it opened with is no change.
    const tenths = Math.round(hours * 10);
    if (tenths === tenthsOfHour(own.reduce((sum, entry) => sum + entry.now, 0))) continue;
    const most = own.reduce((sum, entry) => sum + entry.keptMinutes, 0);
    const caps = capAuthorMinutes(entries, authorId, tenths >= tenthsOfHour(most) ? most : tenths * 6);
    for (const entry of own) {
      const kept = caps.get(entry.seq) ?? entry.keptMinutes;
      if (kept !== entry.now) out.set(entry.seq, kept);
    }
  }
  return { ok: true, value: out };
}

// The form's "personAi:<person id>" boxes: each person's AI-assisted hours. Evidence for the next pass, like "AI hours".
function personAi(formData: FormData, fresh: readonly DeskShip["journals"][number][]): { ok: true; value: Record<string, number> } | { ok: false; message: string } {
  const out: Record<string, number> = {};
  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("personAi:")) continue;
    const authorId = key.slice("personAi:".length);
    const value = text(raw).trim();
    const own = fresh.filter((entry) => entry.authorId === authorId);
    if (value === "" || own.length === 0) continue;
    const hours = Number(value);
    const have = own.reduce((sum, entry) => sum + Math.max(0, entry.minutes), 0);
    if (!Number.isFinite(hours) || hours < 0 || hours * 60 > have + 3) return { ok: false, message: "A person's AI hours can't be more than their hours." };
    out[authorId] = Math.min(have, Math.round(hours * 60));
  }
  return { ok: true, value: out };
}

export async function reviewVerdict(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const kind = verdictKindOf(text(formData.get("verdict")));
  if (!kind) return error("That verdict is not known.");
  const note = cleanNote(text(formData.get("note")));
  if (!note) return error("Feedback is required for every verdict.", "note");
  if (note.length > NOTE_MAX) return error(`Keep the feedback under ${NOTE_MAX} characters.`, "note");
  const now = new Date();
  // A first pass on your own ship, under an owner's exception, is recorded as such and earns no reviewer pay.
  const actor = await actorFor(staff, ship.facts, now);
  const selfReviewed = actor.selfReview === true;
  const plan = mayGiveVerdict(actor, ship.facts, kind, now);
  if (!plan.ok) return error(plan.message);
  const { stage, final, proposal, reroute } = plan.value;
  // Around the submission deadline the builder's note also says until when they can ship again (submission-deadline.ts).
  const notice = kind === "needs_changes" ? resubmitNotice(ship, now, submissionDeadline()) : null;
  const builderNote = notice ? `${note}\n\n${notice}` : note;
  if (builderNote.length > NOTE_MAX) return error(`Keep the feedback under ${NOTE_MAX - (notice?.length ?? 0) - 2} characters: the resubmit date is added to it.`, "note");
  const reasonCode = reasonCodeOf(formData.get("reasonCode"));
  // The claim, as in Pixl's journals: the time approved before (whatever it was credited at), plus this cycle's entries, an untouched
  // entry in full and a cut one at what the reviewer kept. claimNow is the same before any cut, for the deflation-reason rule.
  const caps = kind === "approve" ? personCaps(formData, ship.journals.filter((entry) => entry.status !== "approved")) : { ok: true as const, value: new Map<number, number>() };
  if (!caps.ok) return error(caps.message);
  const personAiMinutes = personAi(formData, ship.journals.filter((entry) => entry.status !== "approved"));
  if (!personAiMinutes.ok) return error(personAiMinutes.message);
  // A per-person cut is a decision on that person's entries, applied here so the totals and the split below read it.
  const cutShip: DeskShip = caps.value.size === 0 ? ship : {
    ...ship,
    journals: ship.journals.map((entry) => (caps.value.has(entry.seq) ? { ...entry, reviewAction: caps.value.get(entry.seq)! >= entry.minutes ? "approve-all" : "partial", keptMinutes: caps.value.get(entry.seq)! } : entry)),
  };
  const fresh = cutShip.journals.filter((entry) => entry.status !== "approved");
  const freshKept = keptTotal(forVerdict({ ...cutShip, journals: fresh }));
  const journalMinutes = ship.approvedMinutes + (freshKept.ok ? freshKept.value.kept : 0);
  const claimNow = ship.approvedMinutes + fresh.reduce((sum, entry) => sum + Math.max(0, entry.minutes), 0);
  // Pixl's "Credited hours" box: one total for the ship, at most the claim. Left at the claim (the box's default, to a tenth of an
  // hour) it credits the claim exactly.
  const credited = creditedMinutesOf(formData.get("approvedHours"), journalMinutes);
  if (!credited.ok) return error(credited.message, "approvedHours");
  const keptMinutes = credited.value ?? journalMinutes;
  // The form's "AI hours": evidence for the next pass. The credit is the hours box, never worked out from this.
  const aiRaw = text(formData.get("aiHours")).trim();
  const aiHours = aiRaw === "" ? null : Number(aiRaw);
  if (aiHours !== null && !(Number.isFinite(aiHours) && aiHours >= 0 && aiHours * 60 <= claimNow + 3)) return error("AI hours can't be more than the hours claimed.", "aiHours");
  const people = Object.values(personAiMinutes.value);
  const aiMinutes = people.length > 0 ? people.reduce((sum, minutes) => sum + minutes, 0) : aiHours === null ? null : Math.min(claimNow, Math.round(aiHours * 60));
  const journals = forVerdict(cutShip);
  const effect = reroute ? null : verdictEffect(kind === "approve" ? { kind } : kind === "needs_changes" ? { kind, reason: note, reasonCode } : { kind, reason: note }, journals, { stage: stage === "first-pass" ? "first-pass" : "second-pass", priorApprovedMinutes: ship.approvedMinutes, creditedMinutes: keptMinutes });
  if (effect && !effect.ok) return error(effect.message);
  const auditNoteRaw = text(formData.get("auditNote")).slice(0, 4000);
  // The owners' review questions for this ship's track. A required one must be answered to approve; the answers are kept on the
  // verdict's audit row with each label as it reads now.
  const answers = readFieldAnswers(fieldsForTrack(await listReviewFields(), ship.track), (name) => text(formData.get(name)), kind === "approve" && !reroute);
  if (!answers.ok) return error(answers.message, answers.field);
  if (kind === "approve") {
    const parsed = parseAuditNote(auditNoteRaw);
    const sections: AuditSections = {
      technicalFeatures: parsed["TECHNICAL FEATURES"],
      deflationReason: parsed["DEFLATION REASON"],
      ageJustification: parsed["AGE JUSTIFICATION"],
      notes: parsed.NOTES,
    };
    // Which sections are needed comes from the ship and the decisions, not from the caller: a caller cannot drop the age
    // justification by clearing a flag, or hide a deflation by rebuilding the note without its reason section.
    const checked = validateAuditSections(sections, {
      technicalFeatures: true,
      deflationReason: keptMinutes < claimNow,
      ageJustification: turnedNineteenSinceShipping(ship.owner.birthday, ship.firstShippedAt, now),
      notes: true,
    });
    if (!checked.ok) return error(checked.message, checked.field);
  }
  const credit = updateShipCredit({ priorApprovedMinutes: ship.approvedMinutes, totalMinutes: keptMinutes });
  const evidence = {
    aiMinutes,
    ...(people.length > 0 ? { personAiMinutes: personAiMinutes.value } : {}),
    auditNote: auditNoteRaw,
    repoOpened: text(formData.get("repoOpened")) === "1",
    demoOpened: text(formData.get("demoOpened")) === "1",
    // The timers come from the browser: whole seconds, zero to a day, nothing else reaches the audit row.
    repoSeconds: cleanSeconds(text(formData.get("repoSeconds"))),
    demoSeconds: cleanSeconds(text(formData.get("demoSeconds"))),
    totalSeconds: cleanSeconds(text(formData.get("totalSeconds"))),
  };
  const personMinutes = caps.value.size === 0 ? {} : { personMinutes: Object.fromEntries([...new Set(fresh.map((entry) => entry.authorId))].map((authorId) => [authorId, fresh.filter((entry) => entry.authorId === authorId).reduce((sum, entry) => sum + keptNow(entry), 0)])) };
  const fieldAnswers = answers.value.length === 0 ? {} : { fieldAnswers: answers.value };
  // A final-pass verdict on a ship that never got its fraud score says so in the audit record.
  const unscored = stage !== "first-pass" && (await noFraudScore(db(), ship));
  const base = { claimedMinutes: ship.claimedMinutes, approvedMinutes: keptMinutes, priorApprovedMinutes: ship.approvedMinutes, reviewer: viewer.displayName, ...evidence, ...personMinutes, ...fieldAnswers, ...(selfReviewed ? { selfReview: true } : {}), ...(unscored ? { fraudScore: SCORE_NOT_RUN } : {}) };
  const guard = { id: ship.id, status: ship.status, claimedBy: actor.id, heldAt: null, ...LIVE_PROJECT };
  // A verdict also ends a sent-back ship's place at the front of the queue.
  const reviewedAs = { statusChangedAt: now, revertedAt: null, ...CLEAR_CLAIM };

  return run(async () => {
    await db().$transaction(async (tx) => {
      // Every affected person's row first, in the order unship and correction use. A ledger write later in this transaction
      // takes a lock on it through the foreign key, so locking the project first could deadlock against them.
      const people = await lockShipPeople(tx, ship);
      const before = { status: ship.status };
      // Each author is paid for the minutes their own entries kept; the team's total is what one person would get for them.
      const split = kind === "approve"
        ? teamApprovalPay({ ownerId: ship.owner.id, priorApprovedMinutes: ship.approvedMinutes, totalMinutes: keptMinutes, entries: creditEntries(cutShip.journals), held: await heldByPerson(tx, ship.id, people) })
        : { ore: 0, pays: [] };
      const ore = split.ore;
      const team = split.pays.length > 1 ? { split: Object.fromEntries(split.pays.map((pay) => [pay.personId, pay.ore])) } : {};
      // An approval waits while the builder or anyone it would pay is banned: their share is frozen with them.
      if (kind === "approve" && !reroute) {
        await refuseIfFrozen(tx, ship, [ship.owner.id, ...split.pays.filter((pay) => pay.ore > 0).map((pay) => pay.personId)], "Approve this ship once the ban is lifted.");
      }
      // The per-person cuts, written as decisions on those entries, guarded on the decision just read.
      for (const entry of ship.journals) {
        const kept = caps.value.get(entry.seq);
        if (kept === undefined) continue;
        must(await tx.journalEntry.updateMany({
          where: { id: entry.id, projectId: ship.id, status: { not: "approved" }, reviewAction: entry.reviewAction, keptMinutes: entry.keptMinutes },
          data: { reviewAction: kept >= entry.minutes ? "approve-all" : "partial", keptMinutes: kept, reviewReason: kept >= entry.minutes ? null : entry.reviewReason || PERSON_CUT_REASON },
        }));
      }
      if (reroute) {
        // Overturning a ban proposal with an approval: back to the second pass for the approval. The overturner's approval is now the
        // first pass, with their note and hours, so the proposer is not shown as having approved.
        must(await tx.project.updateMany({ where: guard, data: { firstPassBy: actor.id, firstPassAt: now, firstPassNote: note, firstPassMinutes: keptMinutes, firstPassAiMinutes: aiMinutes, proposedBanBy: null, proposedBanReason: null, triage: null, triageBy: null, triageNote: null, triageAt: null, ...reviewedAs } }));
        await audit(tx, { actorId: actor.id, action: "review.verdict", ship, reason: note, before, after: { ...base, verdict: "ban_overturned", status: "second-pass" } });
        return;
      }
      if (kind === "approve" && stage === "first-pass") {
        // Parked: a software ship waits for Robert's fraud score. Hardware is never sent to Robert, so it goes straight to the
        // second pass, as in Pixl. Either way its Ore stays pending, and the reviewer's pay row stays pending too.
        const parked = ship.kind === "hardware" ? "second-pass" : PARKED_STATUS;
        must(
          await tx.project.updateMany({
            where: guard,
            data: { status: parked, firstPassBy: actor.id, firstPassAt: now, firstPassNote: note, firstPassMinutes: keptMinutes, firstPassAiMinutes: aiMinutes, reviewNote: null, reviewReason: null, ...reviewedAs },
          }),
        );
        for (const pay of split.pays) {
          if (pay.ore > 0) await ledgerRow(tx, { personId: pay.personId, projectId: ship.id, amountOre: pay.ore, status: "pending", kind: "approved_hours", reason: `Pending: ${hoursCount(pay.newMinutes, "approved")} recommended at the first pass on ${ship.title}.`, now });
        }
        if (!selfReviewed) await reviewerPay(tx, actor.id, ship, "first-pass-approve", "first-pass");
        await audit(tx, { actorId: actor.id, action: "review.verdict", ship, reason: note, before, after: { ...base, verdict: "first_pass_approved", status: parked, pendingOre: ore, ...team } });
        return;
      }
      if (kind === "approve") {
        // The second pass: the Ore becomes confirmed. The pending row is reversed, then the confirmed row is written. The Era base
        // records what was approved before this Era, so Era Points count only this Era's minutes (era-points.ts).
        const stored = await tx.project.findUnique({ where: { id: ship.id }, select: { eraBaseMinutes: true, eraBaseStartedAt: true } });
        const eraBase = eraBaseForApproval({ eraStart: eraConfigFromEnvironment()?.startedAt ?? null, storedFor: stored?.eraBaseStartedAt ?? null, storedMinutes: stored?.eraBaseMinutes ?? 0, priorApprovedMinutes: ship.approvedMinutes });
        must(
          await tx.project.updateMany({
            where: guard,
            data: { status: "approved", approvedMinutes: keptMinutes, ...eraBase, reviewNote: note, reviewReason: null, isUpdate: false, assignedTo: null, reshippedAt: null, assignmentRemindedAt: null, proposedBanBy: null, proposedBanReason: null, ...reviewedAs },
          }),
        );
        // Every entry of this cycle is now approved: a cut one at what its decision kept, an untouched one in full (Pixl's journals).
        await tx.journalEntry.updateMany({ where: { projectId: ship.id, status: { not: "approved" } }, data: { status: "approved" } });
        // A total below what the entries keep is shared between them, so each author's progress takes their part of it.
        const counted = cutShip.journals.map((entry) => ({ id: entry.id, fresh: entry.status !== "approved", minutes: Math.max(0, keptNow(entry) - (entry.totalCutMinutes ?? 0)) }));
        const cuts = totalCut({ priorApprovedMinutes: ship.approvedMinutes, totalMinutes: keptMinutes, entries: counted });
        for (const [id, cut] of cuts) {
          await tx.journalEntry.updateMany({ where: { id, projectId: ship.id }, data: { totalCutMinutes: { increment: cut } } });
        }
        await releasePending(tx, ship, people, "Pending Ore released on final approval.", now);
        for (const pay of split.pays) {
          if (pay.ore > 0) await ledgerRow(tx, { personId: pay.personId, projectId: ship.id, amountOre: pay.ore, status: "confirmed", kind: "approved_hours", reason: `Approved: ${hoursCount(pay.newMinutes, "new")} on ${ship.title}.`, now });
        }
        await reviewerPay(tx, actor.id, ship, "approve", "final");
        // Each author's newly approved minutes on a team ship, for their own YSWS submission record (airtable-submit.ts).
        const newMinutesBy: Record<string, number> = {};
        for (const entry of counted.filter((item) => item.fresh)) {
          const authorId = cutShip.journals.find((journal) => journal.id === entry.id)!.authorId;
          newMinutesBy[authorId] = (newMinutesBy[authorId] ?? 0) + Math.max(0, entry.minutes - (cuts.get(entry.id) ?? 0));
        }
        const byPerson = Object.keys(newMinutesBy).some((authorId) => authorId !== ship.owner.id) ? { newMinutesBy } : {};
        await audit(tx, { actorId: actor.id, action: "review.verdict", ship, reason: note, before, after: { ...base, verdict: "approved", status: "approved", ore, newMinutes: credit.newMinutes, ...team, ...byPerson } });
        return;
      }
      if (kind === "needs_changes") {
        // A reviewer who let their 72 hours run out gives the ship up. One who passed it on in time keeps it, however long the
        // second pass then takes.
        const lapsed = ship.firstPassBy !== ship.assignedTo && assignmentWindow({ reshippedAt: ship.reshippedAt, now }).backToQueue;
        const assignee = lapsed ? null : ship.assignedTo;
        must(
          await tx.project.updateMany({
            where: guard,
            data: { status: "needs-changes", reviewNote: builderNote, reviewReason: reasonCode, assignedTo: assignee ?? (selfReviewed ? null : actor.id), reshippedAt: null, assignmentRemindedAt: null, proposedBanBy: null, proposedBanReason: null, ...reviewedAs },
          }),
        );
        await releasePending(tx, ship, people, "Pending Ore released: changes were requested.", now);
        if (!selfReviewed) await reviewerPay(tx, actor.id, ship, "needs-changes", stage === "first-pass" ? "first-pass" : "final");
        await audit(tx, { actorId: actor.id, action: "review.verdict", ship, reason: note, before, after: { ...base, verdict: "needs_changes", status: "needs-changes", reasonCode, ...(text(formData.get("notifyOnResubmit")) === "1" ? { notifyOnResubmit: true } : {}) } });
        return;
      }
      if (proposal) {
        // A first-pass ban is a proposal. Nothing is banned and nothing is credited.
        must(
          await tx.project.updateMany({
            where: guard,
            data: { status: "second-pass", firstPassBy: actor.id, firstPassAt: now, firstPassNote: note, firstPassMinutes: null, firstPassAiMinutes: null, proposedBanBy: actor.id, proposedBanReason: note, triage: null, triageBy: null, triageNote: null, triageAt: null, ...reviewedAs },
          }),
        );
        await audit(tx, { actorId: actor.id, action: "review.verdict", ship, reason: note, before, after: { ...base, verdict: "first_pass_banned", status: "second-pass", proposedBy: actor.id } });
        return;
      }
      // A confirmed ban (owner only, checked by the gate). A ban freezes Ore and takes nothing (plans/ROADMAP.md
      // Bans, erasure and privacy): confirmed Ore stays with whoever holds it, and pending Ore stays pending, neither reversed nor confirmed. The
      // project's hours stop counting toward progress (credited-progress-data.ts).
      must(await tx.project.updateMany({ where: guard, data: { status: "banned", bannedAt: now, proposedBanReason: note, assignedTo: null, reshippedAt: null, ...reviewedAs } }));
      await reviewerPay(tx, actor.id, ship, "ban", "final");
      await audit(tx, { actorId: actor.id, action: "review.ban", ship, reason: note, before, after: { ...base, verdict: "banned", status: "banned" } });
    });
    // A final approval makes the public journal link, for the auditors (journal-share-data.ts). It cannot undo the verdict.
    if (!reroute && kind === "approve" && final) await ensureShareLink(ship.id, actor.id);
    // One YSWS submission record per person, as Pixl sends on final approval. Does nothing unless LOADOUT_AIRTABLE_SYNC is on, and
    // never fails the verdict.
    if (!reroute && kind === "approve" && final) await sendOnApproval(ship.id);
    refresh(ship);
    // The builder hears about a first pass, a final approval, changes asked for and a ban. A ban proposal and an overturned one send
    // nothing. The reviewer hears what the verdict paid them.
    const project = { id: ship.id, title: ship.title, ownerId: ship.owner.id };
    if (!reroute && kind === "approve" && !final) await firstPassPassed(project, now);
    if (!reroute && !proposal && kind !== "approve" && kind !== "needs_changes") await projectBanned(project, note, now);
    if (!reroute && !proposal && !selfReviewed) await reviewerPaid(actor.id, project, now);
    const told = kind === "needs_changes" ? "needs_changes" : announcesVerdict(kind, { final, reroute }) ? "approved" : null;
    if (told) {
      const reviewer = text(formData.get("revealName")) === "1" ? viewer.displayName : null;
      await notifyVerdict({ ship: { id: ship.id, title: ship.title, ownerId: ship.owner.id }, verdict: told, note: builderNote, reviewer, decidedAt: now });
    }
    if (announcesVerdict(kind, { final, reroute })) await announceApproval({ id: ship.id, title: ship.title, ownerId: ship.owner.id }, now);
    const message =
      reroute ? "Saved. The ban proposal was overturned and the ship is back in Spot check."
      : kind === "approve" ? (final ? `Saved. Approved, and the Ore is confirmed.${unscored ? " No fraud score was run." : ""}` : ship.kind === "hardware" ? "Saved. Sent to Spot check. The Ore stays pending." : approvesWithoutFraudScore() ? "Saved. Parked: Telescreen is not set up, so an owner or a final reviewer can move it on without a fraud score. The Ore stays pending." : "Saved. Parked until Robert's fraud score clears it. The Ore stays pending.")
      : kind === "needs_changes" ? "Saved. Sent back to the builder."
      : proposal ? "Saved. Ban proposed for an owner to confirm."
      : "Saved. The project is banned.";
    return { status: "saved", message };
  });
}

// ---- Hold ----

// A parked software ship moves to the second pass with no fraud score. While the switch for it is on and Telescreen is off, the
// record gives that as the reason. At any other time it is an owner's own call, so they write why, and the reason also goes in the
// ship's notes, where the final reviewer reads it.
export async function skipFraudScore(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const noScoreComing = approvesWithoutFraudScore();
  const gate = maySkipFraudScore(actor, ship.facts, noScoreComing);
  if (!gate.ok) return error(gate.message);
  const given = noScoreComing ? { ok: true as const, reason: SKIP_REASON } : checkReason(formData.get("reason"));
  if (!given.ok) return error(given.message, "reason");
  const now = new Date();
  return run(async () => {
    await db().$transaction(async (tx) => {
      must(await tx.project.updateMany({ where: { id: ship.id, status: PARKED_STATUS, submittedAt: ship.submittedAt, heldAt: null, ...LIVE_PROJECT }, data: { status: "second-pass", statusChangedAt: now, ...CLEAR_CLAIM } }));
      await audit(tx, { actorId: actor.id, action: FRAUD_SKIP_ACTION, ship, reason: given.reason, before: { status: PARKED_STATUS }, after: { status: "second-pass", fraudScore: SCORE_NOT_RUN, reviewer: viewer.displayName } });
      if (!noScoreComing) await audit(tx, { actorId: actor.id, action: "review.note", ship, reason: given.reason, after: { body: `Moved to Spot check without a fraud score: ${given.reason}`, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Moved to Spot check. No fraud score was run." };
  });
}

export async function placeHold(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const now = new Date();
  const actor = await actorFor(staff, ship.facts, now);
  const placed = mayHold(actor, ship.facts, text(formData.get("reason")), now);
  if (!placed.ok) return error(placed.message, "reason");
  return run(async () => {
    await db().$transaction(async (tx) => {
      // Compare and swap on the hold just read, so a hold placed by someone else in between is not overwritten.
      must(
        await tx.project.updateMany({
          where: { id: ship.id, status: ship.status, heldBy: ship.heldBy, ...LIVE_PROJECT },
          data: { heldAt: placed.value.at, heldBy: actor.id, holdReason: placed.value.reason, ...CLEAR_CLAIM },
        }),
      );
      await audit(tx, { actorId: actor.id, action: "review.hold", ship, reason: placed.value.reason, before: { heldBy: ship.heldBy }, after: { held: true, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. The ship is on hold." };
  });
}

export async function releaseHold(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const allowed = mayRelease(actor, ship.facts);
  if (!allowed.ok) return error(allowed.message);
  return run(async () => {
    await db().$transaction(async (tx) => {
      must(await tx.project.updateMany({ where: { id: ship.id, heldBy: ship.heldBy, heldAt: { not: null } }, data: { heldAt: null, heldBy: null, holdReason: null } }));
      await audit(tx, { actorId: actor.id, action: "review.release_hold", ship, reason: ship.holdReason ?? "Hold released", before: { heldBy: ship.heldBy }, after: { held: false, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. The hold is released." };
  });
}

// ---- After approval ----

// A correction after approval pays or claws back only the difference from what was already credited. Raising is allowed.
// Hours are corrected per person, as Pixl does: the change in Ore belongs to the person whose hours changed.
export async function correctApprovedHours(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayCorrect(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");

  // Pixl's way: a new total per person, blank leaves them alone. A ship only its builder wrote on may send just `hours`.
  const people = creditedByPerson({ ownerId: ship.owner.id, approvedMinutes: ship.approvedMinutes, journals: ship.journals });
  const team = people.size > 1;
  const changes: { personId: string; from: number; to: number }[] = [];
  let given = 0;
  for (const [personId, person] of people) {
    const raw = (text(formData.get(`hours_${personId}`)) || (!team ? text(formData.get("hours")) : "")).trim();
    if (raw === "") continue;
    const hours = Number(raw);
    if (!Number.isFinite(hours) || hours < 0 || hours > 2000) return error("Corrected hours must be a number from 0 to 2000.", "hours");
    const to = minutesOf(hours);
    // A teammate keeps at most what they claimed; a builder working alone may be raised, as a spot check can find more work.
    if (team && to > person.claimed) return error(`They claimed ${hoursText(person.claimed)} hours, so they can keep at most that.`, "hours");
    given += 1;
    if (to !== person.now) changes.push({ personId, from: person.now, to });
  }
  if (given === 0) return error(team ? "Fill in the new hours for at least one person." : "Corrected hours must be a number from 0 to 2000.", "hours");
  // Cuts first, so Ore they free is there for a raise in the same save.
  changes.sort((a, b) => a.to - a.from - (b.to - b.from));
  const finalMinutes = changes.reduce((sum, change) => sum + change.to - change.from, ship.approvedMinutes);
  return run(async () => {
    const now = new Date();
    let shortfallAll = 0;
    let clawedAll = 0;
    let appliedAll = 0;
    await db().$transaction(async (tx) => {
      // A downward correction is a clawback, so it reads the person's confirmed balance. Lock every affected Person row first, as
      // placeOrder does, so the balance and the ledger row written from it cannot interleave with a concurrent spend.
      const locked = await lockShipPeople(tx, ship);
      await refuseIfFrozen(tx, ship, changes.length ? changes.map((change) => change.personId) : [ship.owner.id], "Correct these hours once the ban is lifted.");
      must(await tx.project.updateMany({ where: { id: ship.id, status: "approved", approvedMinutes: ship.approvedMinutes, ...LIVE_PROJECT }, data: { approvedMinutes: finalMinutes } }));
      let total = ship.approvedMinutes;
      const journals = ship.journals.map((journal) => ({ ...journal }));
      for (const change of changes) {
        const before = total;
        total += change.to - change.from;
        const delta = correctionDelta({ previouslyCreditedOre: creditFor({ approvedMinutes: before }), correctedOre: creditFor({ approvedMinutes: total }) });
        if (!delta.ok) throw new Error(delta.message);
        const entries = creditEntries(journals);
        // A team member's entries keep their new total between them, in proportion to what each claimed, so a later update ship
        // and progress both count exactly this.
        if (team) {
          const theirs = journals.filter((journal) => journal.authorId === change.personId && journal.status === "approved");
          const shares = allocateOre(change.to, theirs.map((journal) => ({ personId: journal.id, minutes: journal.minutes })), "");
          for (const journal of theirs) {
            const kept = Math.min(journal.minutes, shares.get(journal.id) ?? 0);
            const reviewAction = kept >= journal.minutes ? "approve-all" : "partial";
            must(await tx.journalEntry.updateMany({
              where: { id: journal.id, projectId: ship.id, status: "approved", reviewAction: journal.reviewAction, keptMinutes: journal.keptMinutes },
              data: { reviewAction, keptMinutes: kept, totalCutMinutes: 0 },
            }));
            Object.assign(journal, { reviewAction, keptMinutes: kept, totalCutMinutes: 0 });
          }
        }
        let applied = delta.value.deltaOre;
        let clawback = 0;
        let shortfall = 0;
        if (delta.value.deltaOre > 0) {
          applied = correctionPay({ ownerId: ship.owner.id, authorId: change.personId, priorApprovedMinutes: before, correctedMinutes: total, entries, held: await heldByPerson(tx, ship.id, locked) });
        }
        if (delta.value.deltaOre < 0) {
          const held = await tx.ledgerEntry.aggregate({ where: { personId: change.personId, status: "confirmed" }, _sum: { amountOre: true } });
          const plan = clawbackPlan({ netEarnedOre: -delta.value.deltaOre, confirmedBalanceOre: held._sum.amountOre ?? 0 });
          clawback = plan.clawbackOre;
          shortfall = plan.shortfallOre;
          applied = -clawback;
        }
        if (applied !== 0) {
          // The shortfall is already-spent Ore: it is named in the ledger reason and the audit row as well as the message.
          const tail = shortfall > 0 ? `: ${clawback} of ${-delta.value.deltaOre} Ore taken back, ${shortfall} Ore already spent.` : "";
          await ledgerRow(tx, { personId: change.personId, projectId: ship.id, amountOre: applied, status: "confirmed", kind: "adjustment", reason: `Hours corrected on ${ship.title} from ${hoursText(change.from)} to ${hoursText(change.to)}: ${reason.reason}${tail}`, now });
        }
        appliedAll += applied;
        clawedAll += clawback;
        shortfallAll += shortfall;
        await audit(tx, { actorId: actor.id, action: "review.correction", ship, reason: reason.reason, before: { approvedMinutes: before }, after: { approvedMinutes: total, deltaOre: applied, shortfallOre: shortfall, reviewer: viewer.displayName, personId: change.personId, keptMinutesBefore: change.from, keptMinutesAfter: change.to } });
      }
    });
    refresh(ship);
    for (const change of changes) {
      await hoursCorrected({ id: ship.id, title: ship.title, ownerId: ship.owner.id }, { recipientId: change.personId, fromHours: hoursText(change.from), toHours: hoursText(change.to), reason: reason.reason }, now);
    }
    const message = shortfallAll > 0
      ? `Saved. ${clawedAll > 0 ? `Clawed back ${clawedAll} Ore; ` : ""}${shortfallAll} Ore was already spent and could not be taken back.`
      : appliedAll === 0 ? "Saved. The Ore is unchanged." : `Saved. ${appliedAll > 0 ? "Paid" : "Clawed back"} ${Math.abs(appliedAll)} Ore.`;
    return { status: "saved", message };
  });
}

// What a ship forgets when its verdicts stop standing: unship and send back to review clear the same columns.
function verdictReset() {
  return {
    reviewNote: null, reviewReason: null, approvedMinutes: 0, eraBaseMinutes: 0, eraBaseStartedAt: null, isUpdate: false, reshippedAt: null, revertedAt: null,
    firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null, triage: null, triageBy: null, triageNote: null, triageAt: null,
    assignedTo: null, assignmentRemindedAt: null, proposedBanBy: null, proposedBanReason: null, heldAt: null, heldBy: null, holdReason: null, secondPassChecks: [], ...CLEAR_CLAIM,
  };
}

// And every journal entry is undecided again, with no share of an old verdict's lowered total.
const UNDECIDED_AGAIN = { status: "logged", reviewAction: null, keptMinutes: null, totalCutMinutes: 0, reviewReason: null } as const;

// Each person gives back only the confirmed credit they hold for this ship themselves. The caller has locked `people`
// (lockShipPeople) and refused a ban. `lead` starts the ledger reason.
async function clawBack(tx: Tx, ship: Pick<DeskShip, "id" | "title" | "owner">, people: readonly string[], lead: string, now: Date) {
  const held = await heldByPerson(tx, ship.id, people);
  const split: Record<string, { clawedBackOre: number; shortfallOre: number }> = {};
  let clawedBack = 0;
  let shortfallOre = 0;
  for (const personId of people) {
    const net = held.get(personId) ?? 0;
    if (personId !== ship.owner.id && net <= 0) continue;
    // The clawback stops at what the person still holds (confirmed earned minus spent, over every project), so the balance never
    // goes negative silently. What was already spent is the shortfall: it is named in the ledger reason, the audit row and the message.
    const balance = await tx.ledgerEntry.aggregate({ where: { personId, status: "confirmed" }, _sum: { amountOre: true } });
    const plan = clawbackPlan({ netEarnedOre: net, confirmedBalanceOre: balance._sum.amountOre ?? 0 });
    shortfallOre += plan.shortfallOre;
    clawedBack += plan.clawbackOre;
    split[personId] = { clawedBackOre: plan.clawbackOre, shortfallOre: plan.shortfallOre };
    if (plan.clawbackOre > 0) {
      const tail = plan.shortfallOre > 0 ? `: ${plan.clawbackOre} of ${net} Ore taken back, ${plan.shortfallOre} Ore already spent.` : `: ${plan.clawbackOre} Ore taken back.`;
      await ledgerRow(tx, { personId, projectId: ship.id, amountOre: -plan.clawbackOre, status: "confirmed", kind: "adjustment", reason: `${lead} ${ship.title.slice(0, 60)}${tail}`, now });
    }
  }
  return { clawedBack, shortfallOre, split };
}

// Unship a project back to a draft (owner only). From the fraud review (parked), the second pass or approved (unshipFrom). The clearing
// list is Pixl's unshipResetFields, in LOADOUT's columns. Clawback takes back only confirmed credit the ship earned; a parked or
// second-pass ship has none, so nothing is clawed back and its pending Ore is released.
export async function unshipProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayUnship(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  if (!unshipFrom(ship.status)) return error("This project can't be unshipped from where it is.");
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const voidPayout = text(formData.get("voidPayout")) === "on";
  return run(async () => {
    const now = new Date();
    let shortfall = 0;
    let removal: PayoutRemoval = { kind: "none" };
    await db().$transaction(async (tx) => {
      // The clawback reads each person's confirmed balance below. Take the same Person-row locks placeOrder takes before that
      // read, every affected person in id order, so a shop order cannot spend a balance between the check and the clawback row.
      const people = await lockShipPeople(tx, ship);
      // An unship claws back what each holder earned, so it waits while the builder or a holder is banned.
      await refuseIfFrozen(tx, ship, [ship.owner.id, ...(await creditHolders(tx, ship.id))], "Unship this project once the ban is lifted.");
      must(
        await tx.project.updateMany({
          where: { id: ship.id, status: ship.status, ...LIVE_PROJECT },
          data: { status: "draft", submittedAt: null, statusChangedAt: now, changeNote: null, resubmitCount: 0, firstShippedAt: null, ...verdictReset() },
        }),
      );
      await tx.journalEntry.updateMany({ where: { projectId: ship.id }, data: UNDECIDED_AGAIN });
      await releasePending(tx, ship, people, "Pending Ore released: the project was unshipped.", now);
      const { clawedBack, split: clawed, shortfallOre } = await clawBack(tx, ship, people, "Unshipped", now);
      shortfall = shortfallOre;
      if (voidPayout) removal = await removeFirstPassPayout(tx, { actorId: actor.id, projectId: ship.id, reviewerId: ship.firstPassBy, reason: reason.reason });
      const team = Object.keys(clawed).length > 1 ? { split: clawed } : {};
      await audit(tx, { actorId: actor.id, action: "review.unship", ship, reason: reason.reason, before: { status: ship.status, approvedMinutes: ship.approvedMinutes }, after: { verdict: "unshipped", status: "draft", clawedBackOre: clawedBack, shortfallOre: shortfall, reviewer: viewer.displayName, ...team } });
    });
    refresh(ship);
    await projectUnshipped({ id: ship.id, title: ship.title, ownerId: ship.owner.id }, reason.reason, now);
    if (voidPayout) await payoutRemoved({ id: ship.id }, now);
    const spent = shortfall > 0 ? ` ${shortfall} Ore of what it earned was already spent, so that part was not taken back.` : "";
    return { status: "saved", message: `Saved. The project is a draft again.${spent}${payoutRemovalNote(removal)}` };
  });
}

// Pixl's reReviewProject: an approved or needs-changes ship goes back to review (owner only). The verdict is void: the ship is
// first in the first-pass queue (oldest sent back first), every entry is undecided again, and the Ore it earned is taken back from
// everyone credited, with unship's locked and ban-aware clawback. The next approval pays the whole ship again, less anything
// already spent that could not be taken back (team-credit.ts counts what each person still holds). Reviewer pay stays.
export async function sendBackToReview(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayShelve(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  if (ship.facts.shelved) return error("Restore or unarchive this project first.");
  if (ship.status !== "approved" && ship.status !== "needs-changes") return error("Only an approved project or one waiting on changes can be sent back to review.");
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  return run(async () => {
    const now = new Date();
    let shortfall = 0;
    let taken: Record<string, { clawedBackOre: number; shortfallOre: number }> = {};
    await db().$transaction(async (tx) => {
      const people = await lockShipPeople(tx, ship);
      await refuseIfFrozen(tx, ship, [ship.owner.id, ...(await creditHolders(tx, ship.id))], "Send this project back once the ban is lifted.");
      must(
        await tx.project.updateMany({
          where: { id: ship.id, status: ship.status, ...LIVE_PROJECT },
          data: { status: "submitted", submittedAt: ship.submittedAt ?? now, statusChangedAt: now, ...verdictReset(), revertedAt: now },
        }),
      );
      await tx.journalEntry.updateMany({ where: { projectId: ship.id }, data: UNDECIDED_AGAIN });
      await releasePending(tx, ship, people, "Pending Ore released: the project was sent back to review.", now);
      const { clawedBack, split, shortfallOre } = await clawBack(tx, ship, people, "Sent back to review:", now);
      shortfall = shortfallOre;
      taken = split;
      const team = Object.keys(split).length > 1 ? { split } : {};
      await audit(tx, { actorId: actor.id, action: "review.revert", ship, reason: reason.reason, before: { status: ship.status, approvedMinutes: ship.approvedMinutes }, after: { verdict: "reverted", status: "submitted", clawedBackOre: clawedBack, shortfallOre, reviewer: viewer.displayName, ...team } });
    });
    refresh(ship);
    const ore = Object.fromEntries(Object.entries(taken).map(([personId, row]) => [personId, row.clawedBackOre]));
    await projectSentBack({ id: ship.id, title: ship.title, ownerId: ship.owner.id }, reason.reason, ore, now);
    const spent = shortfall > 0 ? ` ${shortfall} Ore of what it earned was already spent, so that part was not taken back.` : "";
    return { status: "saved", message: `Saved. The project is back at the front of the review queue.${spent}` };
  });
}

// Send a second-pass ship back to the first pass (owner or final reviewer, review-decisions.ts maySendBack). The ship returns to the
// queue with its first-pass recommendation and the claim cleared, and the pending Ore that recommendation wrote is released. Nothing
// confirmed changes, and the journal decisions on entries that were not approved before are cleared for the fresh look.
export async function sendBackShip(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = maySendBack(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const voidPayout = text(formData.get("voidPayout")) === "on";
  return run(async () => {
    const now = new Date();
    let removal: PayoutRemoval = { kind: "none" };
    await db().$transaction(async (tx) => {
      // Pending Ore is reversed for each person below, so their rows are locked first, as every credit path does.
      const people = await lockShipPeople(tx, ship);
      must(
        await tx.project.updateMany({
          where: { id: ship.id, status: "second-pass", heldAt: null, proposedBanBy: null, ...LIVE_PROJECT },
          data: {
            status: "submitted", statusChangedAt: now,
            firstPassBy: null, firstPassAt: null, firstPassNote: null, firstPassMinutes: null, firstPassAiMinutes: null, triage: null, triageBy: null, triageNote: null, triageAt: null, secondPassChecks: [], ...CLEAR_CLAIM,
          },
        }),
      );
      await releasePending(tx, ship, people, "Pending Ore released: the ship went back to the first pass.", now);
      await clearJournalDecisions(tx, ship.id);
      if (voidPayout) removal = await removeFirstPassPayout(tx, { actorId: actor.id, projectId: ship.id, reviewerId: ship.firstPassBy, reason: reason.reason });
      await audit(tx, { actorId: actor.id, action: "review.sendback", ship, reason: reason.reason, before: { status: "second-pass", firstPassBy: ship.firstPassBy }, after: { verdict: "sent_back", status: "submitted", reviewer: viewer.displayName } });
    });
    refresh(ship);
    if (voidPayout) await payoutRemoved({ id: ship.id }, now);
    return { status: "saved", message: `Saved. The ship is back in the first-pass queue.${payoutRemovalNote(removal)}` };
  });
}

// ---- Evidence ----

// "Re-run the evidence": reads Hackatime again for the builder and every accepted collaborator, and runs the double-dip check and the
// pre-check again for this ship (review-decisions.ts mayRerunEvidence). At most once per ship every RERUN_GAP_MINUTES, since each run
// spends GitHub, Hackatime and model calls. The desk forgets its cached commits and README in the same request
// (reviewer-dash/app/actions-review.ts). A failed part is named in the message; it never writes a verdict.
export async function rerunEvidence(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const actor = await actorFor(staff, ship.facts);
  const gate = mayRerunEvidence(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const now = new Date();
  const recent = await db().auditEvent.findFirst({
    where: { action: "review.rerun", targetType: "project", targetId: ship.id, createdAt: { gte: new Date(now.getTime() - RERUN_GAP_MINUTES * 60_000) } },
    select: { createdAt: true },
  });
  if (recent) return error(`The evidence was read again less than ${RERUN_GAP_MINUTES} minutes ago. Try again a little later.`);
  return run(async () => {
    const team = [ship.owner.id, ...ship.facts.collaboratorIds];
    const parts = await Promise.allSettled([
      Promise.all(team.map((personId) => syncPerson(personId, now))),
      runDoubleDipCheck(ship.id),
      precheckOne(ship.id),
    ]);
    const failed = ["Hackatime", "the double-dip check", "the pre-check"].filter((_, index) => parts[index].status === "rejected");
    await db().$transaction(async (tx) => {
      await audit(tx, { actorId: actor.id, action: "review.rerun", ship, reason: `Read the evidence again for ${ship.title}.`, after: { reviewer: viewer.displayName, people: team.length, failed } });
    });
    refresh(ship);
    return { status: "saved", message: failed.length === 0 ? "Saved. The evidence was read again." : `Saved. The evidence was read again, but ${failed.join(" and ")} could not run.` };
  });
}

// Dismiss one evidence flag with a reason (evidence-flags.ts). Any reviewer of the ship's queue may, the builder and collaborators
// excepted. The flag must be one the ship shows now, so nothing else can be written under its key. Dismissing twice keeps the first.
export async function dismissEvidenceFlag(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const gate = mayAddNote(actor, ship.facts);
  if (!gate.ok) return error(gate.message);
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return error(reason.message, "reason");
  const key = text(formData.get("key")).trim().slice(0, 200);
  // A flagged check is dismissed by its own row ("check:<id>", or "check:<id>:<finding>"); anything else is an evidence flag.
  const [, checkId] = /^check:([^:]+)/.exec(key) ?? [];
  const loaded = checkId ? null : await flagInputFor(db(), ship.id);
  const flag = checkId
    ? await db().fraudCheck.findFirst({ where: { id: checkId, projectId: ship.id, status: "flagged", kind: { in: ["double-dip", "fraudy", "precheck"] } }, select: { kind: true } })
    : loaded ? evidenceFlags(loaded.input).find((item) => item.key === key) : undefined;
  if (!flag) return error("That flag is not on this ship any more.");
  return run(async () => {
    await db().$transaction(async (tx) => {
      const existing = await tx.evidenceFlagDismissal.findUnique({ where: { projectId_key: { projectId: ship.id, key } } });
      if (existing) return;
      await tx.evidenceFlagDismissal.create({ data: { projectId: ship.id, key, dismissedById: actor.id, reason: reason.reason } });
      await audit(tx, { actorId: actor.id, action: "review.flag_dismiss", ship, reason: reason.reason, after: { key, kind: flag.kind, reviewer: viewer.displayName } });
    });
    refresh(ship);
    return { status: "saved", message: "Saved. The flag is dismissed." };
  });
}

// ---- Notes ----

export async function addReviewNote(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const actor = await actorFor(staff, ship.facts);
  const own = mayAddNote(actor, ship.facts);
  if (!own.ok) return error(own.message);
  const body = text(formData.get("body")).trim().slice(0, 2000);
  if (!body) return error("Write the note first.", "body");
  const file = formData.get("image");
  let image = "";
  if (file instanceof File && file.size > 0) {
    if (!uploadsEnabled()) return error("Screenshots are switched off here, so nothing was saved.", "image");
    if (file.size > NOTE_IMAGE_MAX_BYTES) return error("A screenshot can be up to 3 MB.", "image");
    try {
      const picture = await processImage(new Uint8Array(await file.arrayBuffer()), "photo");
      image = await saveImage(noteFolder(ship.id), picture.bytes, picture.type);
    } catch (failure) {
      if (failure instanceof UploadError) return error(failure.message, "image");
      throw failure;
    }
  }
  const result = await run(async () => {
    await db().$transaction(async (tx) => {
      // The status is checked again inside the transaction, so a ship unshipped to a draft a moment ago gets no note.
      if ((await tx.project.count({ where: { id: ship.id, status: { in: [...NOTE_STATUSES] } } })) === 0) throw new Race();
      await audit(tx, { actorId: actor.id, action: "review.note", ship, reason: body, after: { body, ...(image ? { image } : {}), reviewer: viewer.displayName, stage: stageOf(ship.facts) } });
    });
    return { status: "saved", message: "Saved." };
  });
  // A note that was not written leaves no file behind.
  if (image && result.status !== "saved") await removeImage(image).catch(() => {});
  return result;
}

// Only the writer can change a note. The change is a new audit row beside the note, which itself is never rewritten.
export async function editReviewNote(_prev: FormState, formData: FormData): Promise<FormState> {
  const { viewer, actor: staff } = await context();
  const ship = await shipFrom(formData);
  if (!ship) return error(NOT_FOUND);
  const actor = await actorFor(staff, ship.facts);
  const own = mayAddNote(actor, ship.facts);
  if (!own.ok) return error(own.message);
  const body = text(formData.get("body")).trim().slice(0, 2000);
  if (!body) return error("Write the note first.", "body");
  const noteId = text(formData.get("note"));
  return run(async () => {
    const written = noteId ? await db().auditEvent.findFirst({ where: { id: noteId, targetType: "project", targetId: ship.id, action: "review.note", actorId: actor.id }, select: { id: true } }) : null;
    if (!written) return error("You can only edit your own notes.");
    await db().$transaction(async (tx) => {
      await audit(tx, { actorId: actor.id, action: "review.note_edit", ship, reason: body, after: { noteId, body, reviewer: viewer.displayName } });
    });
    return { status: "saved", message: "Saved." };
  });
}
