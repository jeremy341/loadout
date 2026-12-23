// The review desk's smaller actions against a real database: the Flagship mark, the checklist, editing a submission, taking back
// first-pass pay, the deadline extension and the self-review exception. Only the session and Next's cache are stood in.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import * as realSession from "./session";

type Viewer = { id: string; displayName: string; access: Record<string, unknown> };
let viewer: Viewer;
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const extras = await import("./desk-extras");
const actions = await import("./review-actions");
const { endingScoreRows, earningsByReviewer } = await import("@/reviewer-dash/lib/reviewerRecords");

const RUN = `desk${Date.now().toString(36)}`;
const IDLE = { status: "idle" } as const;
const REASON = "Checked the evidence on the project and the ledger before doing this.";
const ids = { owner: "", builder: "", first: "", final: "" };

const reviewer = (id: string, over: Record<string, unknown> = {}): Viewer => ({
  id,
  displayName: "Reviewer",
  access: { isOwner: false, isReviewer: true, canSecondPass: false, canEditSubmission: false, reviewQueues: "both", ...over },
});
const finalReviewer = () => reviewer(ids.final, { canSecondPass: true, canEditSubmission: true });
const owner = () => reviewer(ids.owner, { isOwner: true, canSecondPass: true, canEditSubmission: true });

function form(seq: number | null, fields: Record<string, string> = {}): FormData {
  const fd = new FormData();
  if (seq !== null) fd.set("ship", String(seq));
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

async function ship(ownerId: string, data: Record<string, unknown> = {}) {
  return db().project.create({
    data: { ownerId, title: `${RUN} ship`, status: "second-pass", submittedAt: new Date(), firstShippedAt: new Date(), statusChangedAt: new Date(), ...data },
    select: { id: true, seq: true },
  });
}
const row = (id: string) => db().project.findUniqueOrThrow({ where: { id } });
const audits = async (targetId: string) => (await db().auditEvent.findMany({ where: { targetId }, orderBy: { createdAt: "asc" } })).map((event) => event.action);
const payout = (projectId: string, status = "pending") => db().reviewPayout.create({ data: { reviewerId: ids.first, projectId, kind: "first-pass-approve", amountOre: 4, status } });

describe.skipIf(!process.env.DATABASE_URL)("review desk extras", () => {
  beforeAll(async () => {
    for (const key of Object.keys(ids) as (keyof typeof ids)[]) {
      ids[key] = (await db().person.create({ data: { email: `${RUN}-${key}@example.test`, displayName: `${RUN}${key}`, handle: `${RUN}${key}` }, select: { id: true } })).id;
    }
    await db().roleGrant.create({ data: { personId: ids.first, role: "reviewer" } });
  });

  afterAll(async () => {
    const people = Object.values(ids);
    const projects = (await db().project.findMany({ where: { ownerId: { in: people } }, select: { id: true } })).map((project) => project.id);
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().selfReviewException.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: [...projects, ...people] } }, { actorId: { in: people } }] } });
    await db().journalEntry.deleteMany({ where: { projectId: { in: projects } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().roleGrant.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("the Flagship mark is set and removed, and refused on your own ship", async () => {
    const project = await ship(ids.builder);
    viewer = reviewer(ids.first);
    expect((await extras.setFlagship(IDLE, form(project.seq, { flagship: "1" }))).status).toBe("saved");
    expect((await row(project.id)).flagshipBy).toBe(ids.first);
    expect((await extras.setFlagship(IDLE, form(project.seq, { flagship: "0" }))).status).toBe("saved");
    expect((await row(project.id)).flagshipAt).toBeNull();
    viewer = reviewer(ids.builder);
    expect((await extras.setFlagship(IDLE, form(project.seq, { flagship: "1" }))).status).toBe("error");
    expect(await audits(project.id)).toEqual(["review.flagship", "review.flagship"]);
  });

  test("only a final reviewer ticks the checklist", async () => {
    const project = await ship(ids.builder);
    viewer = reviewer(ids.first);
    expect((await extras.setSecondPassCheck(IDLE, form(project.seq, { field: "time", checked: "true" }))).status).toBe("error");
    viewer = finalReviewer();
    await extras.setSecondPassCheck(IDLE, form(project.seq, { field: "hours", checked: "true" }));
    await extras.setSecondPassCheck(IDLE, form(project.seq, { field: "time", checked: "true" }));
    expect((await row(project.id)).secondPassChecks).toEqual(["time", "hours"]);
  });

  test("editing a submission needs the right and records what was there before", async () => {
    const project = await ship(ids.builder);
    viewer = reviewer(ids.first);
    expect((await extras.editSubmission(IDLE, form(project.seq, { editedName: "New name" }))).status).toBe("error");
    viewer = finalReviewer();
    expect((await extras.editSubmission(IDLE, form(project.seq, { editedName: "New name", editedRepoUrl: "http://example.test/x" }))).status).toBe("error");
    expect((await extras.editSubmission(IDLE, form(project.seq, { editedName: "New name" }))).status).toBe("saved");
    expect((await row(project.id)).title).toBe("New name");
    const event = await db().auditEvent.findFirstOrThrow({ where: { targetId: project.id, action: "review.edit_submission" } });
    expect(event.before).toEqual({ title: `${RUN} ship` });
  });

  test("first-pass pay is cancelled once, without a ledger row, and paid pay stays", async () => {
    const project = await ship(ids.builder, { firstPassBy: ids.first });
    const pending = await payout(project.id);
    viewer = reviewer(ids.first);
    expect((await extras.removeShipPayout(IDLE, form(project.seq, { reason: REASON }))).status).toBe("error");
    viewer = finalReviewer();
    expect((await extras.removeShipPayout(IDLE, form(project.seq, { reason: REASON }))).status).toBe("saved");
    expect((await db().reviewPayout.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe("cancelled");
    expect((await extras.removeShipPayout(IDLE, form(project.seq, { reason: REASON }))).status).toBe("error");
    expect(await db().ledgerEntry.count({ where: { projectId: project.id } })).toBe(0);
    expect(await audits(project.id)).toEqual(["review.payout_removed"]);

    const other = await ship(ids.builder, { firstPassBy: ids.first });
    const paid = await payout(other.id, "paid");
    expect((await extras.removeShipPayout(IDLE, form(other.seq, { reason: REASON }))).status).toBe("error");
    expect((await db().reviewPayout.findUniqueOrThrow({ where: { id: paid.id } })).status).toBe("paid");
  });

  test("sending a ship back can void the first-pass pay", async () => {
    const kept = await ship(ids.builder, { firstPassBy: ids.first });
    const keptPay = await payout(kept.id);
    const voided = await ship(ids.builder, { firstPassBy: ids.first, secondPassChecks: ["time"] });
    const voidedPay = await payout(voided.id);
    viewer = finalReviewer();
    expect((await actions.sendBackShip(IDLE, form(kept.seq, { reason: REASON }))).status).toBe("saved");
    expect((await actions.sendBackShip(IDLE, form(voided.seq, { reason: REASON, voidPayout: "on" }))).status).toBe("saved");
    expect((await db().reviewPayout.findUniqueOrThrow({ where: { id: keptPay.id } })).status).toBe("pending");
    expect((await db().reviewPayout.findUniqueOrThrow({ where: { id: voidedPay.id } })).status).toBe("cancelled");
    expect((await row(voided.id)).secondPassChecks).toEqual([]);
  });

  test("an owner extends one project, only while a deadline is configured", async () => {
    const project = await ship(ids.builder, { status: "needs-changes" });
    viewer = owner();
    const before = process.env.LOADOUT_SUBMISSION_DEADLINE;
    delete process.env.LOADOUT_SUBMISSION_DEADLINE;
    expect((await extras.extendSubmission(IDLE, form(project.seq, { reason: REASON }))).status).toBe("error");
    process.env.LOADOUT_SUBMISSION_DEADLINE = "2027-01-01T00:00:00Z";
    expect((await extras.extendSubmission(IDLE, form(project.seq, { reason: REASON }))).status).toBe("saved");
    expect((await row(project.id)).deadlineExtendedUntil!.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    viewer = finalReviewer();
    expect((await extras.extendSubmission(IDLE, form(project.seq, { reason: REASON }))).status).toBe("error");
    if (before === undefined) delete process.env.LOADOUT_SUBMISSION_DEADLINE;
    else process.env.LOADOUT_SUBMISSION_DEADLINE = before;
  });

  test("a self-review exception covers the first pass only, pays no reviewer Ore and can be ended", async () => {
    const own = await ship(ids.first, { status: "submitted" });
    viewer = reviewer(ids.first);
    expect((await actions.claimShip(IDLE, form(own.seq))).status).toBe("error");

    viewer = owner();
    // Only reviewers and owners can be named.
    expect((await extras.grantSelfReview(IDLE, form(null, { personId: ids.builder, days: "3", reason: REASON }))).status).toBe("error");
    expect((await extras.grantSelfReview(IDLE, form(null, { personId: ids.first, days: "31", reason: REASON }))).status).toBe("error");
    expect((await extras.grantSelfReview(IDLE, form(null, { personId: ids.first, days: "3", reason: REASON }))).status).toBe("saved");

    viewer = reviewer(ids.first);
    expect((await actions.claimShip(IDLE, form(own.seq))).status).toBe("saved");
    expect((await actions.reviewVerdict(IDLE, form(own.seq, { verdict: "needs_changes", note: "Please add a readme to the repository." }))).status).toBe("saved");
    expect(await db().reviewPayout.count({ where: { projectId: own.id } })).toBe(0);
    expect((await row(own.id)).assignedTo).toBeNull();

    // The second pass still refuses anyone on the ship.
    const parked = await ship(ids.first, { status: "second-pass" });
    viewer = reviewer(ids.first, { canSecondPass: true });
    expect((await actions.claimShip(IDLE, form(parked.seq))).status).toBe("error");

    const grant = await db().selfReviewException.findFirstOrThrow({ where: { personId: ids.first } });
    viewer = owner();
    expect((await extras.revokeSelfReview(IDLE, form(null, { id: grant.id }))).status).toBe("saved");
    const later = await ship(ids.first, { status: "submitted" });
    viewer = reviewer(ids.first);
    expect((await actions.claimShip(IDLE, form(later.seq))).status).toBe("error");
  });

  test("earnings leave out cancelled pay, and the ending score drops a removed first pass", async () => {
    const earned = await earningsByReviewer();
    const label = [...earned.keys()].find((key) => key.includes(`${RUN}first`.toLowerCase()));
    const rows = await db().reviewPayout.findMany({ where: { reviewerId: ids.first, status: { in: ["pending", "paid"] } } });
    expect(label && earned.get(label)).toBe(rows.reduce((sum, pay) => sum + pay.amountOre, 0));

    const project = await ship(ids.builder);
    const at = (ms: number) => new Date(Date.UTC(2031, 0, 10) + ms);
    const event = (action: string, after: Record<string, unknown>, when: Date) =>
      db().auditEvent.create({ data: { actorId: ids.first, action, targetType: "project", targetId: project.id, reason: "r", after: after as never, createdAt: when } });
    await event("review.verdict", { verdict: "first_pass_approved" }, at(0));
    await event("review.verdict", { verdict: "needs_changes" }, at(1000));
    const window = { start: new Date(Date.UTC(2031, 0, 1)), end: new Date(Date.UTC(2031, 0, 20)) };
    expect((await endingScoreRows(window))[0]).toMatchObject({ reviewerId: ids.first, points: 4 });
    await event("review.payout_removed", { reviewerId: ids.first }, at(2000));
    expect((await endingScoreRows(window))[0]).toMatchObject({ points: 1, approvals: 0, returns: 1 });
  });
});
