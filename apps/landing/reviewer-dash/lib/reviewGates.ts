// Who may do what to one ship on the review page, as plain functions. The page uses them to decide what to show and the server
// actions use the same ones to decide what to allow, so the two cannot drift apart (permissions audit M1 and M5). Each one returns a
// refusal message, or null when the thing is allowed. Nothing here reads a request, a database or a cookie.
//
// Every refusal is one small check, and a function lists its checks in order: the first refusal wins, so the order is the policy.

export type GateViewer = {
  isOwner: boolean;
  /** False for a person set to not review (the no_review marker), owners included. */
  isReviewer: boolean;
  canSecondPass: boolean;
};

export type GateShip = {
  status: string;
  isReal: boolean;
  isHeld: boolean;
  isBanned: boolean;
  /** The viewer owns the project, or collaborates on it (a pending invite counts). */
  isOwn: boolean;
  /** A first-pass reviewer proposed a ban; an owner confirms or overturns it with the verdict. */
  isProposedBan?: boolean;
  /** Archived or rejected: nothing about it can be reviewed until it is restored. */
  isShelved?: boolean;
};

type Check<T> = (input: T) => string | null;
type Who = { viewer: GateViewer; ship: GateShip };

const OWN_MESSAGE = "You can't review a project you own or collaborate on.";
const NOT_REVIEWING = "Your account is set to not review.";

const refuseIf = (refused: boolean, message: string): string | null => (refused ? message : null);

// The first refusal in order, or null when every check allows it.
function firstRefusal<T>(input: T, checks: readonly Check<T>[]): string | null {
  for (const check of checks) {
    const refusal = check(input);
    if (refusal !== null) return refusal;
  }
  return null;
}

const isHeldOrBanned = (ship: GateShip): boolean => ship.isHeld || ship.isBanned || !!ship.isShelved;
const canReviewFinalPass = (viewer: GateViewer): boolean => viewer.isOwner || viewer.canSecondPass;
const refuseNotReviewing: Check<Who> = ({ viewer }) => refuseIf(!viewer.isReviewer, NOT_REVIEWING);

// ---- The verdict form (page, M5) ----

/** `ownProposal`: the viewer proposed the ban that waits, and is not an owner, so another person has to decide it. */
type VerdictShip = GateShip & { isProposedBan: boolean; secondPassStage: boolean; ownProposal?: boolean };

// The project's own owner is refused like a collaborator, and so is a person set to not review.
const cannotJudge = (viewer: GateViewer, ship: GateShip): boolean => ship.isOwn || !viewer.isReviewer;

// The stage decides who may give a verdict: first pass for any reviewer, a ban proposal for final reviewers, the final pass for owners
// and final reviewers.
function stageAllowsVerdict(viewer: GateViewer, ship: VerdictShip): boolean {
  if (ship.status === "shipped") return true;
  if (ship.isProposedBan) return viewer.canSecondPass;
  if (ship.secondPassStage) return canReviewFinalPass(viewer);
  return false;
}

/**
 * Whether the page shows the verdict form. The project's own owner is refused like a collaborator, and so is an owner with the
 * no_review marker: the actions refuse both, so the form never offers a verdict that always fails.
 */
export function mayShowVerdictForm(viewer: GateViewer, ship: VerdictShip): boolean {
  if (isHeldOrBanned(ship) || cannotJudge(viewer, ship) || ship.ownProposal) return false;
  return stageAllowsVerdict(viewer, ship);
}

/**
 * Whether the verdict bar offers a ban. A first pass proposes one; in the final stage only an owner gives or confirms it
 * (review-rules.ts canConfirmBan), so nobody else is shown a button that is always refused.
 */
export function mayShowBan(viewer: Pick<GateViewer, "isOwner">, finalStage: boolean): boolean {
  return !finalStage || viewer.isOwner;
}

// ---- Acting on one ship (every project action) ----

type ProjectAction = {
  isReviewer: boolean;
  /** Owners and collaborators of the ship are refused unless the action says otherwise. */
  owns: boolean;
  queueAllowed: boolean;
  allowOwn?: boolean;
  needsReviewer?: boolean;
  ownMessage?: string;
};

const needsReviewerAndIsNot = (action: ProjectAction): boolean => action.needsReviewer !== false && !action.isReviewer;
const ownsAndMayNot = (action: ProjectAction): boolean => !action.allowOwn && action.owns;

const PROJECT_ACTION_CHECKS: readonly Check<ProjectAction>[] = [
  (action) => refuseIf(needsReviewerAndIsNot(action), NOT_REVIEWING),
  (action) => refuseIf(!action.queueAllowed, "This project isn't in your review queue."),
  (action) => refuseIf(ownsAndMayNot(action), action.ownMessage ?? OWN_MESSAGE),
];

/**
 * The refusals every project action runs before it touches a ship. The role gate of the action says who may try; this says
 * whether they may do it to THIS ship, whatever the page showed.
 */
export function projectActionRefusal(action: ProjectAction): string | null {
  return firstRefusal(action, PROJECT_ACTION_CHECKS);
}

// ---- Claims ----

type SampleClaim = { held: boolean; banned: boolean; holder: string | null; me: string };

const heldByAnother = (claim: SampleClaim): boolean => Boolean(claim.holder) && claim.holder !== claim.me;

const SAMPLE_CLAIM_CHECKS: readonly Check<SampleClaim>[] = [
  (claim) => refuseIf(claim.held || claim.banned, "This project is on hold or banned, so it can't be claimed."),
  (claim) => refuseIf(heldByAnother(claim), `${claim.holder} is already reviewing this.`),
];

/** What stops a sample ship being claimed (the rules of beginReviewClaim). `holder` is who holds a live claim now. */
export function sampleClaimRefusal(claim: SampleClaim): string | null {
  return firstRefusal(claim, SAMPLE_CLAIM_CHECKS);
}

// ---- Unship and send back (M1) ----

// The stages a reviewer-side unship starts from. Sample ships use Pixl's words, real ships the desk's mapped words.
const SAMPLE_UNSHIPPABLE = ["second_review", "fraud_review"];
const REAL_UNSHIPPABLE = ["second_review", "fraud_review", "fraud-review", "approved"];

// A real ship needs an owner; a sample ship needs an owner or a final reviewer.
const mayUnshipByRole = ({ viewer, ship }: Who): boolean => (ship.isReal ? viewer.isOwner : canReviewFinalPass(viewer));
const unshipRoleMessage = (isReal: boolean): string =>
  isReal ? "Only an owner can unship a ship." : "Only an owner or a final reviewer can unship a ship.";
const unshippableStages = (isReal: boolean): string[] => (isReal ? REAL_UNSHIPPABLE : SAMPLE_UNSHIPPABLE);

const UNSHIP_CHECKS: readonly Check<Who>[] = [
  refuseNotReviewing,
  (who) => refuseIf(!mayUnshipByRole(who), unshipRoleMessage(who.ship.isReal)),
  ({ ship }) => refuseIf(ship.isOwn, "You can't unship a project you own or collaborate on."),
  ({ ship }) => refuseIf(ship.isHeld, "This project is on hold. Release the hold first."),
  ({ ship }) => refuseIf(!unshippableStages(ship.isReal).includes(ship.status), "This project can't be unshipped from where it is."),
];

/**
 * Unship to draft. The page shows the form only when this is null, and unshipProject refuses with the same message. A real ship
 * needs an owner (lib/platform/review-decisions.ts mayUnship, which the platform action checks again); a sample ship needs an owner
 * or a final reviewer. Neither is for a ship the viewer owns or collaborates on, or one on hold.
 */
export function unshipRefusal(viewer: GateViewer, ship: GateShip): string | null {
  return firstRefusal({ viewer, ship }, UNSHIP_CHECKS);
}

const SEND_BACK_CHECKS: readonly Check<Who>[] = [
  refuseNotReviewing,
  ({ viewer }) => refuseIf(!canReviewFinalPass(viewer), "Only an owner or a final reviewer can send a ship back to the first pass."),
  ({ ship }) => refuseIf(ship.isOwn, "You can't send back a project you own or collaborate on."),
  ({ ship }) => refuseIf(!!ship.isShelved, "This project is archived or rejected."),
  ({ ship }) => refuseIf(isHeldOrBanned(ship), "This project is on hold or banned."),
  ({ ship }) => refuseIf(ship.status !== "second_review", "Only a ship awaiting its final pass can be sent back."),
  ({ ship }) => refuseIf(!!ship.isProposedBan, "A ban proposal is confirmed or overturned with the verdict, not sent back."),
];

/**
 * Send a ship awaiting its final pass back to the first pass. Final reviewers and owners only, on a ship in that stage that is
 * not their own, not on hold or banned, and not a ban proposal (review-decisions.ts maySendBack, for a real ship).
 */
export function sendBackRefusal(viewer: GateViewer, ship: GateShip): string | null {
  return firstRefusal({ viewer, ship }, SEND_BACK_CHECKS);
}

// ---- Holds ----

const HOLDABLE = ["shipped", "second_review", "fraud_review", "fraud-review"];

/**
 * Whether the page offers a hold: a reviewer, on a ship that waits for review and has none. The ship's owner may hold their own
 * ship, a collaborator may not (review-decisions.ts mayHold, for a real ship).
 */
export function mayShowHold(viewer: GateViewer, ship: GateShip & { isProjectOwner: boolean }): boolean {
  if (!viewer.isReviewer || isHeldOrBanned(ship)) return false;
  if (ship.isOwn && !ship.isProjectOwner) return false;
  return HOLDABLE.includes(ship.status);
}
