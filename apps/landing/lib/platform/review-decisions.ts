// Who may do what to one ship, and what each move leads to. Pure: no database, no clock of its own (the caller passes `now`).
// The server actions in review-actions.ts load the facts, call these, then write. Pixl's authorizeProjectAction, reviewProject
// gates, holdReview and releaseHold (references/pixl/apps/internal-dashboard/app/actions.ts) are the source; the owner's choices
// are in plans/ROADMAP.md. Every function answers { ok: true, ... } or { ok: false, message } in plain words.
//
// API:
//   kindOfTrack(track)                       "hardware" for the Hardware track, else "software" (the desk's two queues)
//   stageOf(ship)                            queue | first-pass | second-pass | proposed-ban | closed
//   authorizeShip(actor, ship, opts?)        Pixl authorizeProjectAction: reviewer, queue scope, self and collaborator and pending invite
//   mayClaim(actor, ship, now)               a claim: queue and role per stage, assignment lock, other reviewer's live claim, hold
//   mayGiveVerdict(actor, ship, verdict, now) first pass, second pass and proposed ban gates, with what the verdict does
//   secondPassVerdictAllowed()               no gate: Robert's score is the evidence, the human triage is gone
//   mayHold(actor, ship) / mayRelease(actor, ship)
//   mayDecideJournal(actor, ship, now)       per-journal decisions need the live claim at either pass
//   mayAddNote(actor, ship)                  a review note: a ship that has been submitted, not a draft or a banned project
//   mayCorrect(actor, ship) / mayUnship(actor, ship)
//   maySendBack(actor, ship)                 a second-pass ship back to the first pass: owner or final reviewer, not held or a ban proposal
//   mayRerunEvidence(actor, ship)            read the repo, Hackatime and the automated checks again for a ship waiting for review
//   NEEDS_CHANGES_REASONS, reasonCodeOf(raw)
import { canReleaseHold, claimState, assignmentWindow, canConfirmBan, canHold, canReview, placeHold, type Checked, type Hold } from "./review-rules";
import { SHELVED_REVIEW_MESSAGE, type Shelved } from "./project-shelf";
import { proposedBanDecision, queueAllows, type ReviewQueueScope } from "@/lib/reviewer/access";

export type DeskKind = "software" | "hardware";
export const kindOfTrack = (track: string | null | undefined): DeskKind => (track === "Hardware" ? "hardware" : "software");

// selfReview: the actor holds an unexpired owner grant (lib/platform/self-review.ts). It lifts the self-review refusal for the first
// pass only; the second pass and everything after it still refuse anyone on the ship.
export type ReviewActor = { id: string; isOwner: boolean; isReviewer: boolean; canSecondPass: boolean; reviewQueues: ReviewQueueScope; selfReview?: boolean };
export const SELF_REVIEW_STATUSES = ["submitted", "in-review"] as const;

export type ShipFacts = {
  ownerId: string;
  kind: DeskKind;
  status: string;
  heldAt: Date | null;
  heldBy: string | null;
  holdReason?: string | null;
  claimedBy: string | null;
  claimedAt: Date | null;
  claimHeartbeatAt: Date | null;
  triage: string | null;
  assignedTo: string | null;
  reshippedAt: Date | null;
  proposedBanBy: string | null;
  // Who passed it at first pass: they do not also give its final verdict unless they are an owner.
  firstPassBy?: string | null;
  // Loaded from ProjectCollaborator: accepted collaborators and pending invites. Self-review is refused against both.
  collaboratorIds: readonly string[];
  pendingInviteIds: readonly string[];
  // The builder is banned now. A ban freezes their Ore (plans/ROADMAP.md, bans), so the ship cannot be
  // approved until the ban is lifted.
  ownerBanned?: boolean;
  // Archived or rejected (project-shelf.ts): nothing about its review can change.
  shelved?: Shelved;
};

export const BANNED_BUILDER_MESSAGE = "The builder is banned, so their Ore is frozen. Approve this ship once the ban is lifted; you can still ask for changes or ban the project.";

export type Stage = "queue" | "first-pass" | "second-pass" | "proposed-ban" | "closed";

export function stageOf(ship: Pick<ShipFacts, "status" | "proposedBanBy">): Stage {
  switch (ship.status) {
    case "submitted":
      return "queue";
    case "in-review":
      return "first-pass";
    case "second-pass":
      return ship.proposedBanBy ? "proposed-ban" : "second-pass";
    default:
      return "closed";
  }
}

const deny = (message: string): { ok: false; message: string } => ({ ok: false, message });
const yes = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

const isFinalReviewer = (actor: ReviewActor): boolean => actor.isOwner || actor.canSecondPass;

// Pixl authorizeProjectAction: a reviewer (an owner set to no_review is not one), inside their queue, and not on a ship they own or
// collaborate on or are invited to. `allowOwn` is the hold exception: the ship's own owner may hold it, a collaborator may not.
export function authorizeShip(actor: ReviewActor, ship: Pick<ShipFacts, "ownerId" | "kind" | "status" | "collaboratorIds" | "pendingInviteIds" | "shelved">, opts: { allowOwn?: boolean; ownMessage?: string } = {}): Checked<true> {
  if (ship.shelved) return deny(SHELVED_REVIEW_MESSAGE[ship.shelved]);
  if (!actor.isReviewer) return deny("Your account is set to not review.");
  if (!queueAllows(actor.reviewQueues, ship.kind)) return deny("This project isn't in your review queue.");
  if (actor.selfReview && (SELF_REVIEW_STATUSES as readonly string[]).includes(ship.status)) return yes(true);
  const reviewerId = actor.id;
  if (opts.allowOwn) {
    if (!canHold({ reviewerId, ownerId: ship.ownerId, collaboratorIds: ship.collaboratorIds, pendingInviteIds: ship.pendingInviteIds })) return deny(opts.ownMessage ?? "You can't review a project you collaborate on.");
    return yes(true);
  }
  if (!canReview({ reviewerId, ownerId: ship.ownerId, collaboratorIds: ship.collaboratorIds, pendingInviteIds: ship.pendingInviteIds })) return deny(opts.ownMessage ?? "You can't review a project you own or collaborate on.");
  return yes(true);
}

function claimOf(ship: ShipFacts, actor: ReviewActor, now: Date) {
  return claimState({ reviewerId: ship.claimedBy, claimedAt: ship.claimedAt, lastHeartbeatAt: ship.claimHeartbeatAt, now, viewerId: actor.id });
}

// The first pass is closed to everyone but the reviewer who asked for changes while their 72 hour window runs. Owners are never
// locked out (Pixl reviewAssignment.ts lockedForViewer).
function assignmentLocked(actor: ReviewActor, ship: ShipFacts, now: Date): boolean {
  if (!ship.assignedTo || ship.assignedTo === actor.id || actor.isOwner) return false;
  return !assignmentWindow({ reshippedAt: ship.reshippedAt, now }).backToQueue;
}

const HOLD_MESSAGE = "This ship is on hold. Release the hold before giving a verdict.";

export const OWN_PASS_MESSAGE = "You passed this in the first pass, so another reviewer gives the final verdict.";

/** The second pass is a second pair of eyes (Pixl's rule): only an owner may take their own first pass through it. */
function ownFirstPass(actor: ReviewActor, ship: ShipFacts, stage: Stage): boolean {
  return stage === "second-pass" && !actor.isOwner && ship.firstPassBy === actor.id;
}

export function mayClaim(actor: ReviewActor, ship: ShipFacts, now: Date): Checked<{ stage: Stage }> {
  const stage = stageOf(ship);
  if (stage === "closed") return deny("This project isn't awaiting review anymore.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (ship.heldAt) return deny("This project is on hold, so it can't be claimed.");
  if (stage !== "queue" && stage !== "first-pass" && !isFinalReviewer(actor)) return deny("Only an owner or a final reviewer works spot checks.");
  if (ownFirstPass(actor, ship, stage)) return deny(OWN_PASS_MESSAGE);
  if ((stage === "queue" || stage === "first-pass") && assignmentLocked(actor, ship, now)) {
    return deny("This project is reserved for the reviewer who requested its changes. It goes back to the shared queue if they don't review it within 3 days of the re-ship.");
  }
  const claim = claimOf(ship, actor, now);
  if (claim.blocksViewer) return deny("Another reviewer is already reviewing this.");
  return yes({ stage });
}

// The loader gives the person's own live claim; used by the gates below.
function holdsClaim(actor: ReviewActor, ship: ShipFacts, now: Date): boolean {
  const claim = claimOf(ship, actor, now);
  return claim.state === "active" && claim.holder === actor.id;
}

// The human triage gate is gone: a verdict is never blocked by triage. Robert's score is recorded as evidence on the ship and read by the final reviewer.
export function secondPassVerdictAllowed(): Checked<true> {
  return yes(true);
}

export type VerdictKind = "approve" | "needs_changes" | "banned";
export type VerdictPlan = {
  stage: "first-pass" | "second-pass" | "proposed-ban";
  // first-pass: an approval is a recommendation, a ban is only a proposal. second-pass: the verdict is final.
  final: boolean;
  // A first-pass ban, or a ban proposal being made.
  proposal: boolean;
  // A non-owner (or owner) overturning a ban proposal with an approval: back to the second pass, no approval yet.
  reroute: boolean;
};

export function mayGiveVerdict(actor: ReviewActor, ship: ShipFacts, kind: VerdictKind, now: Date): Checked<VerdictPlan> {
  const stage = stageOf(ship);
  if (stage === "queue" || stage === "closed") return deny("This project isn't awaiting review anymore.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (ship.heldAt) return deny(HOLD_MESSAGE);
  if (ownFirstPass(actor, ship, stage)) return deny(OWN_PASS_MESSAGE);
  if (stage === "first-pass" && assignmentLocked(actor, ship, now)) return deny("This project is reserved for the reviewer who requested its changes.");
  if (!holdsClaim(actor, ship, now)) return deny("Start reviewing first, or reclaim this project if your lock expired.");
  // An approval recommends or confirms Ore for the builder, so it waits while they are banned. The verdict transaction checks every
  // person it would pay again under their row locks (review-actions.ts); this is the early, readable refusal.
  if (kind === "approve" && ship.ownerBanned) return deny(BANNED_BUILDER_MESSAGE);

  if (stage === "first-pass") {
    return yes({ stage, final: false, proposal: kind === "banned", reroute: false });
  }
  if (!isFinalReviewer(actor)) return deny("Only an owner or a final reviewer gives the final verdict, in Spot check.");

  if (stage === "proposed-ban") {
    const verdict = kind === "banned" ? "ban" : kind === "approve" ? "approved" : "needs_changes";
    const decision = proposedBanDecision({ isOwner: actor.isOwner, canSecondPass: actor.canSecondPass, personId: actor.id }, verdict, { own: false, proposedById: ship.proposedBanBy ?? "" });
    if (decision.kind === "deny") return deny(decision.reason);
    if (decision.kind === "needs_changes") return yes({ stage, final: true, proposal: false, reroute: false });
    if (kind === "banned") {
      const confirmed = canConfirmBan({ confirmerIsOwner: actor.isOwner });
      if (!confirmed.ok) return confirmed;
      return yes({ stage, final: true, proposal: false, reroute: false });
    }
    // An approval overturns the proposal. The ship goes back to the second pass, where the triage and approval happen normally.
    return yes({ stage, final: false, proposal: false, reroute: true });
  }

  const gate = secondPassVerdictAllowed();
  if (!gate.ok) return gate;
  if (kind === "banned") {
    const confirmed = canConfirmBan({ confirmerIsOwner: actor.isOwner });
    if (!confirmed.ok) return confirmed;
  }
  return yes({ stage, final: true, proposal: false, reroute: false });
}

// Any reviewer may hold; the ship's own owner may, a collaborator may not (see `canHold` in review-rules.ts).
export function mayHold(actor: ReviewActor, ship: ShipFacts, reason: string, now: Date): Checked<Hold> {
  const own = authorizeShip(actor, ship, { allowOwn: true });
  if (!own.ok) return own;
  // A ship parked for its fraud score still waits for its final verdict, so it can be held like one.
  if (stageOf(ship) === "closed" && ship.status !== "fraud-review") return deny("Only a ship waiting for review can be held.");
  const existing: Hold | null = ship.heldAt && ship.heldBy ? { by: ship.heldBy, reason: ship.holdReason ?? "", at: ship.heldAt } : null;
  const placed = placeHold({ reason, by: actor.id, now, existing, isOwner: actor.isOwner });
  if (!placed.ok && placed.message.startsWith("Another")) return deny("Another reviewer already holds this review. Only they, or an owner, can change it.");
  return placed;
}

// Moving a parked software ship on with no fraud score (fraud/config.ts approvesWithoutFraudScore), for an owner or a final
// reviewer, as Pixl's manual skip of its fraud desk.
export function maySkipFraudScore(actor: ReviewActor, ship: ShipFacts, available: boolean): Checked<true> {
  if (!available) return deny("A ship can't move on without a fraud score here.");
  if (ship.status !== "fraud-review" || ship.kind !== "software") return deny("Only a software ship waiting for its fraud score can move on without one.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (ship.heldAt) return deny("This project is on hold. Release the hold first.");
  if (!isFinalReviewer(actor)) return deny("Only an owner or a final reviewer can move a ship on without a fraud score.");
  return yes(true);
}

export function mayRelease(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (!ship.heldAt) return deny("Nothing is held.");
  const hold: Hold = { by: ship.heldBy ?? "", reason: ship.holdReason ?? "", at: ship.heldAt };
  if (!canReleaseHold({ hold, releaserId: actor.id, isOwner: actor.isOwner })) return deny("Only the reviewer who held this, or an owner, can release it.");
  return yes(true);
}

export function mayDecideJournal(actor: ReviewActor, ship: ShipFacts, now: Date): Checked<true> {
  const stage = stageOf(ship);
  if (stage !== "first-pass" && stage !== "second-pass") return deny("Journal decisions are made while a ship is in review.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (ship.heldAt) return deny(HOLD_MESSAGE);
  if (stage === "second-pass" && !isFinalReviewer(actor)) return deny("Only an owner or a final reviewer works spot checks.");
  if (!holdsClaim(actor, ship, now)) return deny("Start reviewing first, or reclaim this project if your lock expired.");
  return yes(true);
}

// A review note is written on a ship that is in the review pipeline or has been through it (queue to approved). Not on a draft, a
// banned project, or a status the desk does not know: those would leave audit rows about nothing.
export const NOTE_STATUSES = ["submitted", "in-review", "fraud-review", "second-pass", "needs-changes", "approved"] as const;
export function mayAddNote(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (!(NOTE_STATUSES as readonly string[]).includes(ship.status)) return deny("Notes can only be added to a project that has been submitted for review and is not banned.");
  return yes(true);
}

// Corrections after approval: a final reviewer or an owner, not on their own ship, only on an approved project.
export function mayCorrect(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status !== "approved") return deny("Only an approved project can have its hours corrected.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (!isFinalReviewer(actor)) return deny("Only an owner or a final reviewer can correct approved hours.");
  if (ship.heldAt) return deny(HOLD_MESSAGE);
  return yes(true);
}

// Unship: an owner may return a ship from fraud review, the second pass or approved. The wider stage set follows Pixl; the owner-only
// actor rule stays a LOADOUT rule. Clawback still happens only where confirmed Ore exists, so a parked ship has nothing to take back.
const UNSHIP_STATUSES = ["fraud-review", "second-pass", "approved"] as const;
export function mayUnship(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (!(UNSHIP_STATUSES as readonly string[]).includes(ship.status)) return deny("Only a ship in fraud review, Spot check or approved can be unshipped.");
  const own = authorizeShip(actor, ship);
  if (!own.ok) return own;
  if (!actor.isOwner) return deny("Only an owner can unship a ship.");
  return yes(true);
}

// Move a parked ship on without its fraud score: an owner, never on their own ship or a held one.
export function maySkipFraudScore(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status !== "fraud-review") return deny("Only a ship waiting for its fraud score can be moved on.");
  const own = authorizeShip({ ...actor, selfReview: false }, ship);
  if (!own.ok) return own;
  if (!actor.isOwner) return deny("Only an owner can move a ship on without its fraud score.");
  if (ship.heldAt) return deny("This project is on hold or banned.");
  return yes(true);
}

// Send a ship in the second pass back to the first pass, for an owner or a final reviewer (Pixl's sendBackToFirstPass). A ban proposal
// is not sent back: an owner confirms or overturns it with the verdict. A held ship waits until its hold is released.
export function maySendBack(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status !== "second-pass") return deny("Only a ship awaiting its final pass can be sent back.");
  if (ship.proposedBanBy) return deny("A ban proposal is confirmed or overturned with the verdict, not sent back.");
  const own = authorizeShip(actor, ship, { ownMessage: "You can't send back a project you own or collaborate on." });
  if (!own.ok) return own;
  if (!actor.isOwner && !actor.canSecondPass) return deny("Only an owner or a final reviewer can send a ship back to the first pass.");
  if (ship.heldAt) return deny("This project is on hold or banned.");
  return yes(true);
}

// Read the evidence again (the repo, Hackatime and the automated checks) for a ship that waits for a review. Any reviewer of its queue
// may, the builder and collaborators excepted. It writes no verdict and moves nothing, so a hold does not stop it.
export const RERUN_STATUSES = ["submitted", "in-review", "fraud-review", "second-pass"] as const;
export const RERUN_GAP_MINUTES = 10;
export function mayRerunEvidence(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (!(RERUN_STATUSES as readonly string[]).includes(ship.status)) return deny("Only a ship waiting for review can have its evidence read again.");
  return authorizeShip(actor, ship);
}

// The Flagship mark is cosmetic (Pixl's Beacon): any reviewer of the queue, never on a ship they are on.
export function mayFlagship(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status === "banned" || ship.status === "draft") return deny("Only a submitted project can be marked.");
  return authorizeShip({ ...actor, selfReview: false }, ship);
}

// The second-pass checklist: a final reviewer's own ticks while the ship waits for the final verdict.
export function mayCheckSecondPass(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status !== "second-pass") return deny("The checklist is for a ship waiting for its final pass.");
  const own = authorizeShip({ ...actor, selfReview: false }, ship);
  if (!own.ok) return own;
  if (!isFinalReviewer(actor)) return deny("Only an owner or a final reviewer can update the checklist.");
  return yes(true);
}

// Editing a submission's name, links and description: the edit_submission right (owners and final reviewers have it).
export function mayEditSubmission(actor: ReviewActor, ship: ShipFacts, canEdit: boolean): Checked<true> {
  if (!canEdit) return deny("You can't edit this submission.");
  if (ship.status === "banned" || ship.status === "draft") return deny("Only a submitted project can be edited from the desk.");
  return authorizeShip({ ...actor, selfReview: false }, ship);
}

// Taking back the first-pass reviewer's pay before the final verdict (Pixl's removeFirstPassPayout).
export function mayRemovePayout(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.status !== "fraud-review" && ship.status !== "second-pass") return deny("The first-pass pay can be removed while a ship waits for its final pass.");
  const own = authorizeShip({ ...actor, selfReview: false }, ship);
  if (!own.ok) return own;
  if (!isFinalReviewer(actor)) return deny("Only an owner or a final reviewer can remove first-pass pay.");
  return yes(true);
}

// One project's extension past the submission deadline: owners only, never on a ship they are on.
// Archive, unarchive, reject, restore and send back to review (Pixl's owner actions): an owner, never on their own project or
// team. It does not ask authorizeShip, which refuses the archived and rejected ships these act on.
export function mayShelve(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (!actor.isOwner) return deny("Only an owner can do this.");
  if (ship.ownerId === actor.id || ship.collaboratorIds.includes(actor.id) || ship.pendingInviteIds.includes(actor.id)) return deny("You can't do this on a project you own or collaborate on.");
  return yes(true);
}

export function mayExtendDeadline(actor: ReviewActor, ship: ShipFacts): Checked<true> {
  if (ship.shelved) return deny("An archived or rejected project can't be extended.");
  if (ship.status === "banned") return deny("A banned project can't be extended.");
  if (!actor.isOwner) return deny("Only an owner can extend a project's deadline.");
  if (ship.ownerId === actor.id || ship.collaboratorIds.includes(actor.id) || ship.pendingInviteIds.includes(actor.id)) return deny("You can't extend a project you own or collaborate on.");
  return yes(true);
}

export const NEEDS_CHANGES_REASONS = ["track", "readme", "hours", "ai", "other"] as const;
export type ReasonCode = (typeof NEEDS_CHANGES_REASONS)[number];
export function reasonCodeOf(raw: unknown): ReasonCode {
  return (NEEDS_CHANGES_REASONS as readonly string[]).includes(raw as string) ? (raw as ReasonCode) : "other";
}
