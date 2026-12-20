import { describe, expect, test } from "bun:test";
import {
  mayShowVerdictForm,
  projectActionRefusal,
  sampleClaimRefusal,
  sendBackRefusal,
  unshipRefusal,
  type GateShip,
  type GateViewer,
} from "./reviewGates";

const reviewer: GateViewer = { isOwner: false, isReviewer: true, canSecondPass: false };
const finalReviewer: GateViewer = { isOwner: false, isReviewer: true, canSecondPass: true };
const owner: GateViewer = { isOwner: true, isReviewer: true, canSecondPass: true };
// An owner with the no_review marker: still an owner, no longer a reviewer (resolveAccess clears both review flags).
const ownerNoReview: GateViewer = { isOwner: true, isReviewer: false, canSecondPass: false };

const ship = (over: Partial<GateShip> = {}): GateShip => ({ status: "second_review", isReal: false, isHeld: false, isBanned: false, isOwn: false, ...over });
const form = (over: Partial<GateShip & { isProposedBan: boolean; secondPassStage: boolean }> = {}) => ({
  ...ship({ status: "shipped" }),
  isProposedBan: false,
  secondPassStage: false,
  ...over,
});

describe("mayShowVerdictForm (M5)", () => {
  test("a reviewer sees the form on a first-pass ship", () => {
    expect(mayShowVerdictForm(reviewer, form())).toBe(true);
  });
  test("the project's own owner or a collaborator does not", () => {
    expect(mayShowVerdictForm(reviewer, form({ isOwn: true }))).toBe(false);
    expect(mayShowVerdictForm(owner, form({ isOwn: true }))).toBe(false);
  });
  test("an owner with no_review does not, at either stage", () => {
    expect(mayShowVerdictForm(ownerNoReview, form())).toBe(false);
    expect(mayShowVerdictForm(ownerNoReview, form({ status: "second_review", secondPassStage: true }))).toBe(false);
  });
  test("a held or banned ship has no form", () => {
    expect(mayShowVerdictForm(reviewer, form({ isHeld: true }))).toBe(false);
    expect(mayShowVerdictForm(reviewer, form({ isBanned: true }))).toBe(false);
  });
  test("the final pass is for owners and final reviewers only", () => {
    const second = form({ status: "second_review", secondPassStage: true });
    expect(mayShowVerdictForm(reviewer, second)).toBe(false);
    expect(mayShowVerdictForm(finalReviewer, second)).toBe(true);
    expect(mayShowVerdictForm(owner, second)).toBe(true);
  });
  test("a ban proposal needs a final reviewer", () => {
    const proposal = form({ status: "second_review", isProposedBan: true });
    expect(mayShowVerdictForm(reviewer, proposal)).toBe(false);
    expect(mayShowVerdictForm(finalReviewer, proposal)).toBe(true);
  });
  test("a ship past review has no form", () => {
    expect(mayShowVerdictForm(owner, form({ status: "approved" }))).toBe(false);
  });
});

describe("projectActionRefusal", () => {
  const ok = { isReviewer: true, owns: false, queueAllowed: true };
  test("allows a reviewer on a ship in their queue that is not theirs", () => {
    expect(projectActionRefusal(ok)).toBeNull();
  });
  test("refuses a person set to not review", () => {
    expect(projectActionRefusal({ ...ok, isReviewer: false })).toBe("Your account is set to not review.");
  });
  test("a role may skip the reviewer check where the action allows it", () => {
    expect(projectActionRefusal({ ...ok, isReviewer: false, needsReviewer: false })).toBeNull();
  });
  test("refuses the other queue", () => {
    expect(projectActionRefusal({ ...ok, queueAllowed: false })).toBe("This project isn't in your review queue.");
  });
  test("refuses an own ship, with the action's own wording when given", () => {
    expect(projectActionRefusal({ ...ok, owns: true })).toBe("You can't review a project you own or collaborate on.");
    expect(projectActionRefusal({ ...ok, owns: true, ownMessage: "custom" })).toBe("custom");
    expect(projectActionRefusal({ ...ok, owns: true, allowOwn: true })).toBeNull();
  });
});

describe("sampleClaimRefusal", () => {
  const base = { held: false, banned: false, holder: null as string | null, me: "ada" };
  test("a free ship can be claimed, and your own live claim can be refreshed", () => {
    expect(sampleClaimRefusal(base)).toBeNull();
    expect(sampleClaimRefusal({ ...base, holder: "ada" })).toBeNull();
  });
  test("a ship another reviewer holds can't be taken over", () => {
    expect(sampleClaimRefusal({ ...base, holder: "bob" })).toBe("bob is already reviewing this.");
  });
  test("a held or banned ship can't be claimed", () => {
    expect(sampleClaimRefusal({ ...base, held: true })).toContain("on hold or banned");
    expect(sampleClaimRefusal({ ...base, banned: true })).toContain("on hold or banned");
  });
});

describe("unshipRefusal (M1)", () => {
  test("an owner may unship a ship awaiting its final pass", () => {
    expect(unshipRefusal(owner, ship())).toBeNull();
  });
  test("a final reviewer may unship a sample ship but not a real one", () => {
    expect(unshipRefusal(finalReviewer, ship())).toBeNull();
    expect(unshipRefusal(finalReviewer, ship({ isReal: true }))).toBe("Only an owner can unship a ship.");
  });
  test("a plain reviewer may not, whatever the page showed", () => {
    expect(unshipRefusal(reviewer, ship())).toBe("Only an owner or a final reviewer can unship a ship.");
  });
  test("an owner set to not review may not", () => {
    expect(unshipRefusal(ownerNoReview, ship())).toBe("Your account is set to not review.");
  });
  test("not on your own ship, not on a held one", () => {
    expect(unshipRefusal(owner, ship({ isOwn: true }))).toContain("own or collaborate on");
    expect(unshipRefusal(owner, ship({ isHeld: true }))).toContain("on hold");
  });
  test("only from the stages that can be unshipped", () => {
    expect(unshipRefusal(owner, ship({ status: "shipped" }))).toBe("This project can't be unshipped from where it is.");
    expect(unshipRefusal(owner, ship({ status: "approved" }))).toBe("This project can't be unshipped from where it is.");
    expect(unshipRefusal(owner, ship({ status: "approved", isReal: true }))).toBeNull();
    expect(unshipRefusal(owner, ship({ status: "fraud_review" }))).toBeNull();
  });
});

describe("sendBackRefusal (M1)", () => {
  test("a final reviewer or an owner may send a final-pass ship back", () => {
    expect(sendBackRefusal(finalReviewer, ship())).toBeNull();
    expect(sendBackRefusal(owner, ship())).toBeNull();
  });
  test("a plain reviewer may not", () => {
    expect(sendBackRefusal(reviewer, ship())).toContain("Only an owner or a final reviewer");
  });
  test("an owner set to not review may not", () => {
    expect(sendBackRefusal(ownerNoReview, ship())).toBe("Your account is set to not review.");
  });
  test("not a first-pass ship, not your own, not held or banned, not a ban proposal", () => {
    expect(sendBackRefusal(owner, ship({ status: "shipped" }))).toContain("awaiting its final pass");
    expect(sendBackRefusal(owner, ship({ isOwn: true }))).toContain("own or collaborate on");
    expect(sendBackRefusal(owner, ship({ isHeld: true }))).toContain("on hold or banned");
    expect(sendBackRefusal(owner, ship({ isBanned: true }))).toContain("on hold or banned");
    expect(sendBackRefusal(owner, ship({ isProposedBan: true }))).toContain("ban proposal");
  });
  test("a real ship can be sent back too", () => {
    expect(sendBackRefusal(finalReviewer, ship({ isReal: true }))).toBeNull();
  });
});
