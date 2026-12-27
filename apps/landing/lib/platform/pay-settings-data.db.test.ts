// Reviewer pay against the real database: saving rates, what the desk's verdicts record at those rates, what is due, and paying
// it out once. Run with DATABASE_URL exported and --isolate (the session and next/cache module mocks are process-wide).
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `pay-settings-${Date.now().toString(36)}`;

let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const { db } = await import("./db");
const { reviewVerdict } = await import("./review-actions");
const { DEFAULT_PAY } = await import("./pay-settings");
const { loadPaySettings, savePaySettings, payableByReviewer, payReviewer, setAutoPay, settleShipPay } = await import("./pay-settings-data");

const IDLE = { status: "idle" } as const;
// A different number for every rate, so a row can only have come from the right one.
const RATES = { t1Approve: "7", t1Changes: "3", t2Approve: "11", t2Changes: "5", t2Ban: "13", bonusPercent: "100", bonusEndsAt: null, perks: [{ reviews: "5", perk: "Stickers" }] };

describe.skipIf(!HAS_DB)("reviewer pay against the database", () => {
  const people: string[] = [];
  const projects: string[] = [];
  let owner = "";
  let before: Awaited<ReturnType<typeof loadRow>> = null;
  const loadRow = () => db().paySetting.findUnique({ where: { id: "pay" } });

  const person = async (name: string) => {
    const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
    people.push(row.id);
    return row.id;
  };
  const actAs = (id: string) => {
    viewer = { id, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } };
  };
  async function project(reviewerId: string) {
    const builder = await person("builder");
    const now = new Date();
    const row = await db().project.create({
      data: { ownerId: builder, title: `Pay ${projects.length} ${RUN}`.slice(0, 60), track: "Tools", status: "in-review", submittedAt: now, firstShippedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now },
      select: { id: true, seq: true },
    });
    projects.push(row.id);
    await db().journalEntry.create({ data: { projectId: row.id, authorId: builder, title: "Work", body: "Work on the project.", hours: 2, status: "logged", reviewAction: "approve-all", keptMinutes: 120 } });
    return row;
  }
  async function claimAt(projectId: string, status: "in-review" | "second-pass", reviewerId: string) {
    const now = new Date();
    await db().project.update({ where: { id: projectId }, data: { status, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now, submittedAt: now } });
  }
  const auditNote = buildAuditNote({
    "TECHNICAL FEATURES": "a concrete description of the features I checked",
    "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
    "AGE JUSTIFICATION": "Not applicable for this builder",
    NOTES: "Originality and technical depth were checked against the repo and demo",
  });
  async function verdict(reviewerId: string, seq: number, kind: "approve" | "needs_changes" | "ban") {
    actAs(reviewerId);
    const data = new FormData();
    const fields = { ship: String(seq), verdict: kind, note: "Reviewed the repo and the demo carefully.", auditNote, reasonCode: "readme" };
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    const result = await reviewVerdict(IDLE, data);
    expect(result).toMatchObject({ status: "saved" });
  }
  const payouts = (reviewerId: string) => db().reviewPayout.findMany({ where: { reviewerId }, orderBy: { createdAt: "asc" }, select: { kind: true, amountOre: true, status: true } });
  const due = async (reviewerId: string) => {
    const entry = (await payableByReviewer()).find((row) => row.reviewerId === reviewerId);
    return { ore: entry?.ore ?? 0, waiting: entry?.waiting ?? 0 };
  };
  const ledger = (personId: string) => db().ledgerEntry.findMany({ where: { personId }, select: { amountOre: true, status: true, kind: true, confirmedAt: true } });
  const row = (reviewerId: string, projectId: string | null, kind: string, amountOre: number, createdAt = new Date()) =>
    db().reviewPayout.create({ data: { reviewerId, projectId, kind, amountOre, createdAt } });

  beforeAll(async () => {
    before = await loadRow();
    await db().paySetting.deleteMany({ where: { id: "pay" } });
    owner = await person("owner");
  });
  afterAll(async () => {
    await db().paySetting.deleteMany({ where: { id: "pay" } });
    if (before) await db().paySetting.create({ data: { id: "pay", settings: before.settings as object, updatedById: before.updatedById } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: [...people, ...projects] } }] } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("nothing saved, or a stored row that no longer checks out, means the defaults", async () => {
    expect(await loadPaySettings()).toEqual(DEFAULT_PAY);
    await db().paySetting.create({ data: { id: "pay", settings: { t1Approve: -5 }, updatedById: owner } });
    expect(await loadPaySettings()).toEqual(DEFAULT_PAY);
    await db().paySetting.delete({ where: { id: "pay" } });
  });

  test("a refused save writes nothing", async () => {
    expect((await savePaySettings({ ...RATES, t2Ban: "-1" }, owner)).ok).toBe(false);
    expect(await loadRow()).toBeNull();
    expect(await db().auditEvent.count({ where: { actorId: owner, action: "pay_settings.update" } })).toBe(0);
  });

  test("a save stores the settings in one row with an audit of the old and new values", async () => {
    expect(await savePaySettings({ ...RATES, t1Approve: "6" }, owner)).toEqual({ ok: true });
    expect(await savePaySettings(RATES, owner)).toEqual({ ok: true });
    expect(await loadPaySettings()).toMatchObject({ t1Approve: 7, t2Ban: 13, perks: [{ reviews: 5, perk: "Stickers" }] });
    expect((await loadRow())?.updatedById).toBe(owner);
    const audits = await db().auditEvent.findMany({ where: { actorId: owner, action: "pay_settings.update" }, orderBy: { createdAt: "asc" } });
    expect(audits).toHaveLength(2);
    expect(audits[1]!.before).toMatchObject({ t1Approve: 6 });
    expect(audits[1]!.after).toMatchObject({ t1Approve: 7 });
  });

  test("verdicts record the saved T1 and T2 rates, and T1 approval pay waits for the final approval", async () => {
    await savePaySettings(RATES, owner);
    const [t1, t2] = [await person("t1"), await person("t2")];
    const ship = await project(t1);
    await verdict(t1, ship.seq, "approve");
    expect(await payouts(t1)).toEqual([{ kind: "first-pass-approve", amountOre: 7, status: "pending" }]);
    expect(await due(t1)).toEqual({ ore: 0, waiting: 7 });
    expect((await payReviewer(t1, owner)).ok).toBe(false);

    await claimAt(ship.id, "second-pass", t2);
    await verdict(t2, ship.seq, "approve");
    // The final verdict pays both onto their balances by itself.
    expect(await payouts(t1)).toEqual([{ kind: "first-pass-approve", amountOre: 7, status: "paid" }]);
    expect(await payouts(t2)).toEqual([{ kind: "approve", amountOre: 11, status: "paid" }]);
    expect((await db().ledgerEntry.findMany({ where: { personId: { in: [t1, t2] }, kind: "adjustment" } })).map((e) => e.amountOre).sort((x, y) => x - y)).toEqual([7, 11]);
    expect((await payReviewer(t1, owner)).ok).toBe(false);
  });

  test("changes requested pay at the pass they were asked at, and an overturned first pass keeps its pay", async () => {
    await savePaySettings(RATES, owner);
    const [t1, t2] = [await person("t1"), await person("t2")];
    const early = await project(t1);
    await verdict(t1, early.seq, "needs_changes");
    expect(await payouts(t1)).toEqual([{ kind: "needs-changes", amountOre: 3, status: "paid" }]);

    const late = await project(t1);
    await verdict(t1, late.seq, "approve");
    await claimAt(late.id, "second-pass", t2);
    await verdict(t2, late.seq, "needs_changes");
    expect(await payouts(t2)).toEqual([{ kind: "needs-changes", amountOre: 5, status: "paid" }]);
    expect(await due(t1)).toEqual({ ore: 0, waiting: 0 });
  });

  test("a confirmed ban pays the ban rate and the bonus applies to new verdicts only", async () => {
    await savePaySettings(RATES, owner);
    const reviewer = await person("banner");
    const first = await project(reviewer);
    await claimAt(first.id, "second-pass", reviewer);
    await verdict(reviewer, first.seq, "ban");
    await savePaySettings({ ...RATES, bonusPercent: "200" }, owner);
    const second = await project(reviewer);
    await claimAt(second.id, "second-pass", reviewer);
    await verdict(reviewer, second.seq, "ban");
    expect((await payouts(reviewer)).map((p) => p.amountOre)).toEqual([13, 26]);
  });

  test("a first pass with no verdict after it still waits", async () => {
    const reviewer = await person("order");
    const ship = await project(reviewer);
    const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
    const other = await person("other");
    // Refused, then a new round with no final verdict yet: the first round's pay is due, the second's is not.
    await row(reviewer, ship.id, "first-pass-approve", 2, at(1));
    await row(other, ship.id, "needs-changes", 1, at(2));
    await row(reviewer, ship.id, "first-pass-approve", 4, at(3));
    expect(await due(reviewer)).toEqual({ ore: 2, waiting: 4 });
  });

  test("an approved project with no final row recorded releases the first-pass pay", async () => {
    const reviewer = await person("released");
    const ship = await project(reviewer);
    await row(reviewer, ship.id, "first-pass-approve", 2);
    expect(await due(reviewer)).toEqual({ ore: 0, waiting: 2 });
    await db().project.update({ where: { id: ship.id }, data: { status: "approved" } });
    expect(await due(reviewer)).toEqual({ ore: 2, waiting: 0 });
  });

  test("switched off, a verdict leaves pay owed; the rates form keeps the switch as it is", async () => {
    const reviewer = await person("manual");
    const ship = await project(reviewer);
    await row(reviewer, ship.id, "approve", 2);
    expect((await setAutoPay(false, owner)).ok).toBe(true);
    expect((await savePaySettings(Object.fromEntries(Object.entries(await loadPaySettings()).filter(([key]) => key !== "autoPay")), owner)).ok).toBe(true);
    expect((await loadPaySettings()).autoPay).toBe(false);
    await db().$transaction((tx) => settleShipPay(tx, ship.id, "Ship", new Date()));
    expect(await ledger(reviewer)).toHaveLength(0);
    expect((await payableByReviewer()).find((entry) => entry.reviewerId === reviewer)?.ore).toBe(2);
    expect((await setAutoPay(true, owner)).ok).toBe(true);
  });

  test("paying writes one confirmed ledger entry, marks only the due rows, and cannot pay twice", async () => {
    const reviewer = await person("paid");
    const ship = await project(reviewer);
    await row(reviewer, null, "approve", 2);
    await row(reviewer, null, "needs-changes", 1);
    await row(reviewer, ship.id, "first-pass-approve", 9);
    await db().reviewPayout.create({ data: { reviewerId: reviewer, kind: "approve", amountOre: 50, status: "cancelled" } });
    const now = new Date("2026-12-26T10:00:00Z");

    expect(await payReviewer(reviewer, owner, now)).toEqual({ ok: true, ore: 3 });
    expect(await ledger(reviewer)).toEqual([{ amountOre: 3, status: "confirmed", kind: "adjustment", confirmedAt: now }]);
    const rows = await db().reviewPayout.findMany({ where: { reviewerId: reviewer }, orderBy: { amountOre: "asc" }, select: { amountOre: true, status: true, paidAt: true } });
    expect(rows.map((r) => [r.amountOre, r.status])).toEqual([[1, "paid"], [2, "paid"], [9, "pending"], [50, "cancelled"]]);
    expect(rows[0]!.paidAt).toEqual(now);
    const audit = await db().auditEvent.findFirst({ where: { action: "review_payout.pay", targetId: reviewer } });
    expect(audit).toMatchObject({ actorId: owner, after: { amountOre: 3, payouts: 2 } });

    expect(await payReviewer(reviewer, owner)).toEqual({ ok: false, message: "Nothing is due for that reviewer." });
    expect(await ledger(reviewer)).toHaveLength(1);
  });

  test("two presses at once pay once", async () => {
    const reviewer = await person("race");
    await row(reviewer, null, "approve", 2);
    const results = await Promise.allSettled([payReviewer(reviewer, owner), payReviewer(reviewer, owner)]);
    expect(results.filter((r) => r.status === "fulfilled" && r.value.ok)).toHaveLength(1);
    expect((await ledger(reviewer)).map((entry) => entry.amountOre)).toEqual([2]);
  });
});
