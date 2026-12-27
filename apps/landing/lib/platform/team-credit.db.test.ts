// Team credit against the real database: the review desk's verdict, correction and unship actions, and shop spends running at
// the same time. Run with DATABASE_URL exported and --isolate (the session and next/cache module mocks are process-wide).
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `team-credit-${Date.now().toString(36)}`;

let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const { db } = await import("./db");
const A = await import("./review-actions");
const { placeOrder, shipOrder, cancelOrderAsStaff } = await import("./orders-data");
const { ownTrackProjects } = await import("./api-v1/queries-data");
const { customOrderRequisitionsForPerson } = await import("./custom-orders-data");
const { requisitionsEarned } = await import("./requisitions");
const { lockPeople } = await import("./project-credit-data");
const { banPerson: moderationBan, decideBanProposal, liftBans } = await import("./moderation-data");
const { numericIdFor } = await import("./moderation-rules");
const { completeErasureRequest } = await import("./privacy-erasure");
const { seedShopFromStatic } = await import("./shop-data");

const IDLE = { status: "idle" } as const;
const REASON = "Owner decision after checking the evidence on the project and the ledger.";
const NOTE = "Approved after reviewing the repo and demo.";
const ZERO_HOURS = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };
const SPEND_ITEM = "cable-kit";

const people: string[] = [];
const projects: string[] = [];
let reviewerId = "";
let spendStock: number | null = null;

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function reviewer(): Promise<void> {
  if (reviewerId) return;
  reviewerId = await person("reviewer");
  viewer = { id: reviewerId, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } };
}

type Entry = { authorId: string; minutes: number; status?: string; reviewAction?: string | null; keptMinutes?: number | null };

async function project(ownerId: string, collaboratorIds: string[], entries: Entry[], over: Record<string, unknown> = {}): Promise<{ id: string; seq: number; entryIds: string[] }> {
  await reviewer();
  const now = new Date();
  const row = await db().project.create({
    data: {
      ownerId, title: `Team ${projects.length} ${RUN}`.slice(0, 60), track: "Tools", status: "in-review",
      submittedAt: now, firstShippedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now, ...over,
    },
    select: { id: true, seq: true },
  });
  projects.push(row.id);
  for (const collaborator of collaboratorIds) await db().projectCollaborator.create({ data: { projectId: row.id, personId: collaborator, status: "accepted", invitedById: ownerId } });
  const entryIds: string[] = [];
  for (const entry of entries) {
    const created = await db().journalEntry.create({
      data: {
        projectId: row.id, authorId: entry.authorId, title: "Work", body: "Work on the project.", hours: entry.minutes / 60,
        status: entry.status ?? "logged", reviewAction: entry.reviewAction === undefined ? "approve-all" : entry.reviewAction,
        keptMinutes: entry.keptMinutes === undefined ? entry.minutes : entry.keptMinutes,
      },
      select: { id: true },
    });
    entryIds.push(created.id);
  }
  return { id: row.id, seq: row.seq, entryIds };
}

// What a fraud score clearing a parked ship and a final reviewer claiming it would do.
async function toSecondPass(projectId: string): Promise<void> {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status: "second-pass", claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
}

function form(seq: number, fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("ship", String(seq));
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
const approve = (seq: number) => A.reviewVerdict(IDLE, form(seq, { verdict: "approve", note: NOTE, auditNote }));

type Row = { amountOre: number; status: string; kind: string; reason: string };
async function rows(personId: string, projectId: string): Promise<Row[]> {
  return db().ledgerEntry.findMany({ where: { personId, projectId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { amountOre: true, status: true, kind: true, reason: true } });
}
async function held(personId: string, projectId: string): Promise<number> {
  const sum = await db().ledgerEntry.aggregate({ where: { personId, projectId, status: "confirmed", kind: { in: ["approved_hours", "adjustment"] } }, _sum: { amountOre: true } });
  return sum._sum.amountOre ?? 0;
}
async function pending(personId: string, projectId: string): Promise<number> {
  const sum = await db().ledgerEntry.aggregate({ where: { personId, projectId, status: "pending" }, _sum: { amountOre: true } });
  return sum._sum.amountOre ?? 0;
}
async function balance(personId: string): Promise<number> {
  const sum = await db().ledgerEntry.aggregate({ where: { personId, status: "confirmed" }, _sum: { amountOre: true } });
  return sum._sum.amountOre ?? 0;
}
async function spend(personId: string, amountOre: number): Promise<void> {
  await db().ledgerEntry.create({ data: { personId, amountOre: -amountOre, status: "confirmed", kind: "shop_purchase", reason: "Test spend", confirmedAt: new Date() } });
}

// Other database sessions waiting on a row lock in this database (the test's own transactions included).
async function lockWaiters(): Promise<number> {
  const rows = await db().$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return Number(rows[0]?.n ?? 0);
}
async function until(done: () => Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 4000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}.`);
    await Bun.sleep(25);
  }
}

// Runs a due account erasure for one person now (media removal is skipped: these tests write none).
async function erase(personId: string): Promise<void> {
  const now = new Date();
  const request = await db().erasureRequest.create({ data: { personId, status: "requested", requestedAt: new Date(now.getTime() - 60 * 86_400_000), scheduledFor: new Date(now.getTime() - 86_400_000) } });
  try {
    expect(await completeErasureRequest({ requestId: request.id, now, graceDays: 0 }, { removeMedia: async () => {} })).toBe(true);
  } finally {
    await db().erasureRequest.deleteMany({ where: { id: request.id } });
  }
}
async function pendingAnywhere(personId: string): Promise<number> {
  const sum = await db().ledgerEntry.aggregate({ where: { personId, status: "pending" }, _sum: { amountOre: true } });
  return sum._sum.amountOre ?? 0;
}

// A team ship taken through both passes: owner and teammate each approved for their own entries.
async function approvedTeam(ownerMinutes: number, teammateMinutes: number) {
  const owner = await person("owner");
  const mate = await person("mate");
  const ship = await project(owner, [mate], [{ authorId: owner, minutes: ownerMinutes }, { authorId: mate, minutes: teammateMinutes }]);
  expect((await approve(ship.seq)).status).toBe("saved");
  await toSecondPass(ship.id);
  expect((await approve(ship.seq)).status).toBe("saved");
  return { owner, mate, ship };
}

describe.skipIf(!HAS_DB)("team credit against the database", () => {
  // The spend tests order a real catalog item, which a database that is only migrated does not have.
  beforeAll(async () => {
    await seedShopFromStatic();
  });

  afterAll(async () => {
    if (spendStock !== null) await db().shopOptionStock.updateMany({ where: { itemId: SPEND_ITEM, option: "" }, data: { stock: spendStock } });
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { targetId: { in: [...projects, ...people] } } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a solo ship writes exactly the rows it wrote before team credit", async () => {
    const owner = await person("solo");
    const ship = await project(owner, [], [{ authorId: owner, minutes: 600 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    const title = (await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { title: true } })).title;
    expect(await rows(owner, ship.id)).toEqual([
      { amountOre: 100, status: "pending", kind: "approved_hours", reason: `Pending: 10 approved hours recommended at the first pass on ${title}.` },
      { amountOre: -100, status: "pending", kind: "adjustment", reason: `Pending Ore released on final approval (${title}).` },
      { amountOre: 100, status: "confirmed", kind: "approved_hours", reason: `Approved: 10 new hours on ${title}.` },
    ]);
  });

  test("an entry the reviewer never touched is approved in full, as Pixl's journals are", async () => {
    const owner = await person("untouched");
    const ship = await project(owner, [], [{ authorId: owner, minutes: 120, reviewAction: null, keptMinutes: null }, { authorId: owner, minutes: 0, reviewAction: null, keptMinutes: null }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    const stored = await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { status: true, approvedMinutes: true } });
    expect(stored).toEqual({ status: "approved", approvedMinutes: 120 });
    expect(await held(owner, ship.id)).toBe(20);
    expect(await db().journalEntry.count({ where: { projectId: ship.id, status: { not: "approved" } } })).toBe(0);
  });

  test("the reviewer's ship total lowers the credit, split between the authors by their kept minutes", async () => {
    const owner = await person("total-owner");
    const mate = await person("total-mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300, reviewAction: null, keptMinutes: null }, { authorId: mate, minutes: 300, reviewAction: null, keptMinutes: null }]);
    const lowered = () => A.reviewVerdict(IDLE, form(ship.seq, { verdict: "approve", note: NOTE, auditNote, approvedHours: "6" }));
    // A negative total is refused.
    expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "approve", note: "x", auditNote, approvedHours: "-1" }))).status).toBe("error");
    expect((await lowered()).status).toBe("saved");
    await toSecondPass(ship.id);
    expect((await lowered()).status).toBe("saved");
    expect((await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { approvedMinutes: true } })).approvedMinutes).toBe(360);
    // 6 hours are 60 Ore for the team, split evenly by the equal minutes each kept.
    expect(await held(owner, ship.id)).toBe(30);
    expect(await held(mate, ship.id)).toBe(30);
  });

  test("an update counts the earlier approval at what was credited, not at the entries' full hours", async () => {
    const owner = await person("update-total");
    // 10 hours of entries were approved earlier at a ship total of 2 hours.
    const ship = await project(owner, [], [
      { authorId: owner, minutes: 600, status: "approved", reviewAction: null, keptMinutes: null },
      { authorId: owner, minutes: 240, reviewAction: null, keptMinutes: null },
    ], { approvedMinutes: 120, isUpdate: true, status: "second-pass" });
    // 4 new hours are short of the 5-hour update minimum, even though the old entries hold 8 more hours than were credited.
    const result = await approve(ship.seq);
    expect(result.status).toBe("error");
    expect((result as { message: string }).message).toContain("5 new approved hours");
  });

  test("each teammate gets pending Ore for their own entries, reversed exactly, then confirmed; the total is one person's", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 310);
    expect((await rows(owner, ship.id)).map((row) => [row.status, row.amountOre])).toEqual([["pending", 50], ["pending", -50], ["confirmed", 50]]);
    expect((await rows(mate, ship.id)).map((row) => [row.status, row.amountOre])).toEqual([["pending", 52], ["pending", -52], ["confirmed", 52]]);
    expect(await pending(owner, ship.id)).toBe(0);
    expect(await pending(mate, ship.id)).toBe(0);
    // 610 approved minutes are 102 Ore for one person; the team holds exactly that.
    expect((await held(owner, ship.id)) + (await held(mate, ship.id))).toBe(102);
  });

  test("changes requested after a first pass release every teammate's pending Ore", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 120 }, { authorId: mate, minutes: 180 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await pending(mate, ship.id)).toBe(30);
    await toSecondPass(ship.id);
    expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "needs_changes", note: "The README is missing the build steps.", reasonCode: "readme" }))).status).toBe("saved");
    expect(await pending(owner, ship.id)).toBe(0);
    expect(await pending(mate, ship.id)).toBe(0);
  });

  test("a teammate removed before the final verdict is still paid for their approved work", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 60 }, { authorId: mate, minutes: 120 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await db().projectCollaborator.deleteMany({ where: { projectId: ship.id, personId: mate } });
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await held(mate, ship.id)).toBe(20);
    expect(await held(owner, ship.id)).toBe(10);
  });

  test("an update pays only the authors of the new minutes", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 300);
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: mate, title: "More", body: "More work.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass", isUpdate: true, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await held(owner, ship.id)).toBe(50);
    expect(await held(mate, ship.id)).toBe(100);
  });

  test("a correction is made for one person and changes only their Ore, never paying spent Ore twice", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 310);
    const mateEntry = (await db().journalEntry.findFirstOrThrow({ where: { projectId: ship.id, authorId: mate }, select: { id: true } })).id;
    // A team project needs the person: a project-wide total cannot say whose hours changed.
    const refused = await A.correctApprovedHours(IDLE, form(ship.seq, { hours: "5", reason: REASON }));
    expect(refused.status).toBe("error");
    await spend(mate, 40);
    // 310 minutes down to 10: 102 Ore becomes creditFor(310) = 52 Ore, so 50 Ore are due back from the teammate, who holds 12.
    const down = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${mate}`]: String(10 / 60), reason: REASON }));
    expect(down.status).toBe("saved");
    expect(await held(owner, ship.id)).toBe(50);
    expect(await held(mate, ship.id)).toBe(40);
    expect(await balance(mate)).toBe(0);
    expect(await balance(owner)).toBe(50);
    const after = await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { approvedMinutes: true } });
    expect(after.approvedMinutes).toBe(310);
    expect((await db().journalEntry.findUniqueOrThrow({ where: { id: mateEntry }, select: { keptMinutes: true } })).keptMinutes).toBe(10);
    // Back up to 310: the teammate only gets the 12 Ore that actually came back.
    const up = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${mate}`]: String(310 / 60), reason: REASON }));
    expect(up.status).toBe("saved");
    expect(await held(mate, ship.id)).toBe(52);
    expect(await held(owner, ship.id)).toBe(50);
  });

  test("after a total was lowered, correcting one person leaves the others what they counted", async () => {
    const owner = await person("cut-owner");
    const mate = await person("cut-mate");
    // Two 6 hour entries approved at 8 hours: each counts 4.
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 360 }, { authorId: mate, minutes: 360 }], { status: "approved", approvedMinutes: 480 });
    await db().journalEntry.updateMany({ where: { projectId: ship.id }, data: { status: "approved", totalCutMinutes: 120 } });
    for (const id of [owner, mate]) await db().ledgerEntry.create({ data: { personId: id, projectId: ship.id, amountOre: 40, status: "confirmed", kind: "approved_hours", reason: "Approved.", confirmedAt: new Date() } });
    const result = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${owner}`]: "0", reason: REASON }));
    expect(result.status).toBe("saved");
    expect((await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { approvedMinutes: true } })).approvedMinutes).toBe(240);
    expect(await held(owner, ship.id)).toBe(0);
    expect(await held(mate, ship.id)).toBe(40);
  });

  test("a solo project can still be corrected by its total, as before", async () => {
    const owner = await person("solo");
    const ship = await project(owner, [], [{ authorId: owner, minutes: 600 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    const result = await A.correctApprovedHours(IDLE, form(ship.seq, { hours: "1", reason: REASON }));
    expect(result).toMatchObject({ status: "saved", message: "Saved. Clawed back 90 Ore." });
    expect(await held(owner, ship.id)).toBe(10);
  });

  test("unship claws back from each teammate up to their balance, and approving again pays each only what came back", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 310);
    await spend(mate, 40);
    const unshipped = await A.unshipProject(IDLE, form(ship.seq, { reason: REASON }));
    expect(unshipped.status).toBe("saved");
    expect(await held(owner, ship.id)).toBe(0);
    expect(await held(mate, ship.id)).toBe(40);
    expect(await balance(mate)).toBe(0);
    // Ship and approve again with the same work.
    await db().journalEntry.updateMany({ where: { projectId: ship.id }, data: { reviewAction: "approve-all" } });
    for (const entry of await db().journalEntry.findMany({ where: { projectId: ship.id }, select: { id: true, hours: true } })) {
      await db().journalEntry.update({ where: { id: entry.id }, data: { keptMinutes: Math.round(entry.hours * 60) } });
    }
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await held(owner, ship.id)).toBe(50);
    expect(await held(mate, ship.id)).toBe(52);
    expect(await balance(mate)).toBe(12);
  });

  // The review's cases S1 to S3: Ore one teammate could not give back must not let the team be paid past one person's total.
  async function shortClawback() {
    // The owner's entry claimed 600 minutes and kept 300; the teammate's kept 300. 50 Ore each. The teammate spends 50, then their
    // entry is corrected to 0 and nothing comes back.
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 600, reviewAction: "partial", keptMinutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    await spend(mate, 50);
    const down = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${mate}`]: "0", reason: REASON }));
    expect(down.status).toBe("saved");
    expect(await held(mate, ship.id)).toBe(50);
    return { owner, mate, ship };
  }
  const shipTotal = async (ids: string[], projectId: string) => (await Promise.all(ids.map((id) => held(id, projectId)))).reduce((a, b) => a + b, 0);

  test("a re-approval after an unship never pays the team more than one person would get (S1)", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 300);
    await spend(mate, 50);
    expect((await A.unshipProject(IDLE, form(ship.seq, { reason: REASON }))).status).toBe("saved");
    expect(await held(mate, ship.id)).toBe(50);
    // On the new review the teammate's entry is rejected and the owner adds 300 minutes: 600 approved minutes, 100 Ore.
    const [ownerEntry, mateEntry] = ship.entryIds;
    await db().journalEntry.update({ where: { id: ownerEntry }, data: { reviewAction: "approve-all", keptMinutes: 300 } });
    await db().journalEntry.update({ where: { id: mateEntry }, data: { reviewAction: "reject", keptMinutes: 0 } });
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: owner, title: "More", body: "More work.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await shipTotal([owner, mate], ship.id)).toBe(100);
    expect(await held(owner, ship.id)).toBe(50);
  });

  test("an upward correction after a short clawback never pays the team more than one person would get (S2)", async () => {
    const { owner, mate, ship } = await shortClawback();
    const up = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${owner}`]: "10", reason: REASON }));
    expect(up.status).toBe("saved");
    expect(await shipTotal([owner, mate], ship.id)).toBe(100);
    expect(await held(owner, ship.id)).toBe(50);
  });

  test("an update ship after a short clawback never pays the team more than one person would get (S3)", async () => {
    const { owner, mate, ship } = await shortClawback();
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: owner, title: "More", body: "More work.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass", isUpdate: true, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await shipTotal([owner, mate], ship.id)).toBe(100);
  });

  test("a confirmed ban proposal racing a first-pass approval holds every teammate's pending Ore (S8)", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const proposer = await person("proposer");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    const title = (await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { title: true } })).title;
    const proposal = await db().banProposal.create({ data: { personId: owner, projectId: ship.id, proposedById: proposer, reason: "Copied from another project.", status: "open" } });
    try {
      let ban: ReturnType<typeof decideBanProposal> | null = null;
      // The verdict's transaction: both teammates locked in id order, then a pending row for each, as a first-pass approval writes.
      await db().$transaction(async (tx) => {
        await lockPeople(tx, [owner, mate]);
        ban = decideBanProposal({
          access: { personId: reviewerId, isOwner: true, isReviewer: true, canSecondPass: true } as never,
          actorId: reviewerId, ownerEmails: [], proposalNumber: numericIdFor("proposal", proposal.id), decision: "confirm", note: "Confirmed.",
        });
        await until(async () => (await lockWaiters()) >= 1, "the ban to wait on a teammate's lock");
        await tx.project.update({ where: { id: ship.id }, data: { status: "parked" } });
        for (const id of [owner, mate]) await tx.ledgerEntry.create({ data: { personId: id, projectId: ship.id, amountOre: 50, status: "pending", kind: "approved_hours", reason: `Pending: 5 approved hours recommended at the first pass on ${title}.` } });
      }, { timeout: 15_000 });
      expect((await ban!).ok).toBe(true);
      expect((await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { status: true } })).status).toBe("banned");
      // A ban freezes Ore, it does not take it (owner decision, 14 Dec 2026): the pending rows written by the approval that
      // committed while the ban waited are held, neither reversed nor confirmed.
      expect(await pending(owner, ship.id)).toBe(50);
      expect(await pending(mate, ship.id)).toBe(50);
      expect(await held(owner, ship.id)).toBe(0);
    } finally {
      await db().ban.deleteMany({ where: { personId: owner } });
      await db().modAction.deleteMany({ where: { personId: owner } });
      await db().banProposal.deleteMany({ where: { id: proposal.id } });
    }
  });

  test("a team verdict, a teammate shipping an order and a staff cancel of that order do not deadlock (S9)", async () => {
    const stock = await db().shopOptionStock.findFirst({ where: { itemId: SPEND_ITEM, option: "" }, select: { stock: true } });
    if (spendStock === null) spendStock = stock?.stock ?? null;
    await db().shopOptionStock.updateMany({ where: { itemId: SPEND_ITEM, option: "" }, data: { stock: 1000 } });
    // lo fulfils the order hi bought. A verdict on a ship they both wrote for locks lo, then hi.
    const [lo, hi] = [await person("teammate"), await person("teammate")].sort();
    await db().ledgerEntry.create({ data: { personId: hi, amountOre: 10_000, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
    expect((await placeOrder({ personId: hi, lines: [{ itemId: SPEND_ITEM, quantity: 1 }] })).ok).toBe(true);
    const order = await db().shopOrder.findFirstOrThrow({ where: { personId: hi }, select: { id: true } });
    await db().shopOrder.update({ where: { id: order.id }, data: { status: "packed" } });
    await db().fulfiller.create({ data: { personId: lo, addedById: reviewerId || lo } });
    await db().fulfillmentCommitment.create({ data: { orderId: order.id, fulfillerId: lo } });
    try {
      // Each call settles into a plain object, so a deadlock in any of them is reported, not lost.
      type Settled = { ok: true; value: unknown } | { ok: false; error: string };
      const settle = (work: Promise<unknown>): Promise<Settled> => Promise.resolve(work).then((value) => ({ ok: true as const, value }), (caught) => ({ ok: false as const, error: String(caught).slice(0, 300) }));
      let ship: Promise<Settled> = Promise.resolve({ ok: false, error: "not started" });
      let cancel: Promise<Settled> = Promise.resolve({ ok: false, error: "not started" });
      let cancelled = false;
      const verdict = settle(db().$transaction(async (tx) => {
        await lockPeople(tx, [lo]);
        ship = settle(shipOrder(order.id, lo, { trackingNumber: "TRACK-1234567890" }, false));
        await until(async () => (await lockWaiters()) >= 1, "the shipment to wait on the fulfiller");
        cancel = settle(cancelOrderAsStaff(order.id, reviewerId, "packed", "Cancelled while it was being shipped.")).then((done) => { cancelled = true; return done; });
        await until(async () => cancelled || (await lockWaiters()) >= 2, "the cancel to finish or wait");
        await lockPeople(tx, [hi]);
      }, { timeout: 15_000 }));
      const outcomes = { verdict: await verdict, ship: await ship, cancel: await cancel };
      // No deadlock: the verdict's locks finish, the cancel wins the order and the shipment is then refused (its claim was closed).
      expect(outcomes).toEqual({
        verdict: { ok: true, value: undefined },
        ship: { ok: true, value: expect.objectContaining({ ok: false }) },
        cancel: { ok: true, value: { ok: true } },
      });
      expect((await db().shopOrder.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } })).status).toBe("cancelled");
      expect(await db().ledgerEntry.count({ where: { personId: lo, kind: "fulfilment_payout" } })).toBe(0);
    } finally {
      // A fulfiller with commitments cannot be removed, so the commitments go first.
      await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: lo } });
      await db().fulfiller.deleteMany({ where: { personId: lo } });
    }
  });

  test("a teammate erased between the two passes keeps no pending Ore, and the owner is paid for their own work (S6a)", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await pending(mate, ship.id)).toBe(50);
    await erase(mate);
    expect(await pendingAnywhere(mate)).toBe(0);
    await toSecondPass(ship.id);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await held(owner, ship.id)).toBe(50);
    expect(await pendingAnywhere(owner)).toBe(0);
  });

  test("erasing a banned teammate still reverses their pending Ore: the freeze does not outlive the account", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await pending(mate, ship.id)).toBe(50);
    const banned = await moderationBan({ access: { personId: reviewerId, isOwner: true, isReviewer: true, canSecondPass: true } as never, actorId: reviewerId, personId: mate, ownerEmails: [], reason: "Confirmed fraud on another project.", days: null });
    expect(banned.ok).toBe(true);
    try {
      await erase(mate);
      expect(await pendingAnywhere(mate)).toBe(0);
    } finally {
      await db().ban.deleteMany({ where: { personId: mate } });
      await db().modAction.deleteMany({ where: { personId: mate } });
    }
  });

  test("a teammate erased after approval does not block or shrink the owner's next update (S6b)", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 300);
    await erase(mate);
    expect((await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { approvedMinutes: true } })).approvedMinutes).toBe(300);
    // The erased teammate's minutes no longer count for the owner's track progress either.
    expect((await ownTrackProjects(owner)).filter((row) => row.approvedMinutes > 0)).toEqual([{ track: "Tools", approvedMinutes: 300 }]);
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: owner, title: "More", body: "More work.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass", isUpdate: true, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    expect(await approve(ship.seq)).toMatchObject({ status: "saved" });
    expect(await held(owner, ship.id)).toBe(100);
  });

  test("two final verdicts at once: one wins and the team is paid once", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    const results = await Promise.all([approve(ship.seq), approve(ship.seq), approve(ship.seq)]);
    expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
    expect(await held(owner, ship.id)).toBe(50);
    expect(await held(mate, ship.id)).toBe(50);
    expect(await pending(owner, ship.id)).toBe(0);
    expect(await pending(mate, ship.id)).toBe(0);
  });

  test("verdicts, unships, corrections and shop orders on crossed teams finish without deadlock or a negative balance", async () => {
    const stock = await db().shopOptionStock.findFirst({ where: { itemId: SPEND_ITEM, option: "" }, select: { stock: true } });
    if (spendStock === null) spendStock = stock?.stock ?? null;
    await db().shopOptionStock.updateMany({ where: { itemId: SPEND_ITEM, option: "" }, data: { stock: 1000 } });
    for (let round = 0; round < 4; round += 1) {
      const x = await person("x");
      const y = await person("y");
      // X owns one ship with Y on it, Y owns the other with X on it; each is written by both.
      const first = await project(x, [y], [{ authorId: x, minutes: 300 }, { authorId: y, minutes: 300 }]);
      const second = await project(y, [x], [{ authorId: y, minutes: 300 }, { authorId: x, minutes: 300 }]);
      const third = await project(x, [y], [{ authorId: x, minutes: 120 }, { authorId: y, minutes: 120 }]);
      for (const ship of [first, second, third]) expect((await approve(ship.seq)).status).toBe("saved");
      for (const ship of [second, third]) {
        await toSecondPass(ship.id);
        expect((await approve(ship.seq)).status).toBe("saved");
      }
      await toSecondPass(first.id);
      // Ore that no ship holds, enough for one order each, so no clawback in the race can leave a spend short.
      for (const buyer of [x, y]) await db().ledgerEntry.create({ data: { personId: buyer, amountOre: 25, status: "confirmed", kind: "adjustment", reason: "Test float", confirmedAt: new Date() } });
      const outcomes = await Promise.allSettled([
        approve(first.seq),
        A.unshipProject(IDLE, form(second.seq, { reason: REASON })),
        A.correctApprovedHours(IDLE, form(third.seq, { [`hours_${x}`]: "0.5", reason: REASON })),
        placeOrder({ personId: x, lines: [{ itemId: SPEND_ITEM, quantity: 1 }] }),
        placeOrder({ personId: y, lines: [{ itemId: SPEND_ITEM, quantity: 1 }] }),
      ]);
      const failed = outcomes.filter((outcome) => outcome.status === "rejected").map((outcome) => String((outcome as PromiseRejectedResult).reason));
      expect(failed).toEqual([]);
      for (const outcome of outcomes.slice(0, 3)) expect((outcome as PromiseFulfilledResult<{ status: string }>).value.status).toBe("saved");
      for (const outcome of outcomes.slice(3)) {
        const order = (outcome as PromiseFulfilledResult<Awaited<ReturnType<typeof placeOrder>>>).value;
        expect(order.ok ? "ordered" : order.refusal.code).toBe("ordered");
      }
      expect(await balance(x)).toBeGreaterThanOrEqual(0);
      expect(await balance(y)).toBeGreaterThanOrEqual(0);
      expect(await held(x, first.id)).toBe(50);
      expect(await held(y, first.id)).toBe(50);
    }
    // Four rounds of real database work: about 3 seconds on a quiet runner, over the default 5 on a busy one.
  }, 20_000);

  test("track progress and requisition hours go to whoever did the work", async () => {
    const { owner, mate } = await approvedTeam(300, 3000);
    const mine = (await ownTrackProjects(mate)).filter((row) => row.approvedMinutes > 0);
    expect(mine).toEqual([{ track: "Tools", approvedMinutes: 3000 }]);
    const theirs = (await ownTrackProjects(owner)).filter((row) => row.approvedMinutes > 0);
    expect(theirs).toEqual([{ track: "Tools", approvedMinutes: 300 }]);
    // 50 approved Tools hours earn the teammate their Tools requisitions; the owner's 5 hours earn none.
    const earned = requisitionsEarned({ ...ZERO_HOURS, Tools: 50 });
    expect(earned.Tools).toBeGreaterThan(0);
    expect(await customOrderRequisitionsForPerson(mate)).toEqual(earned);
    expect(await customOrderRequisitionsForPerson(owner)).toEqual(requisitionsEarned({ ...ZERO_HOURS, Tools: 5 }));
  });

  // Until 14 Dec 2026 this test pinned that a ban kept confirmed Ore but released (reversed) every teammate's pending Ore. The
  // owner then decided that a ban freezes Ore and takes nothing (plans/ROADMAP.md, bans), so pending Ore is
  // now held as well: it stays pending, is not confirmed while the project is banned, and the project's hours stop counting.
  test("a confirmed ban keeps Ore already confirmed, holds every teammate's pending Ore, and the hours stop counting", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 300);
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: mate, title: "More", body: "More work.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status: "in-review", isUpdate: true, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await pending(mate, ship.id)).toBe(50);
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass", proposedBanBy: reviewerId, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "ban", note: "Confirmed: the update copies another project." }))).status).toBe("saved");
    expect(await pending(mate, ship.id)).toBe(50);
    expect(await held(mate, ship.id)).toBe(50);
    expect(await held(owner, ship.id)).toBe(50);
    expect((await ownTrackProjects(mate)).filter((row) => row.approvedMinutes > 0)).toEqual([]);
    expect((await ownTrackProjects(owner)).filter((row) => row.approvedMinutes > 0)).toEqual([]);
  });

  // ---- A person ban freezes their Ore (owner decision, 14 Dec 2026; plans/ROADMAP.md, bans) ----

  const OWNER_ACCESS = () => ({ personId: reviewerId, isOwner: true, isReviewer: true, canSecondPass: true }) as never;
  async function banPerson(personId: string): Promise<void> {
    const banned = await moderationBan({ access: OWNER_ACCESS(), actorId: reviewerId, personId, ownerEmails: [], reason: "Confirmed fraud on another project.", days: null });
    expect(banned.ok).toBe(true);
  }
  async function liftBan(personId: string): Promise<void> {
    expect((await liftBans({ access: OWNER_ACCESS(), actorId: reviewerId, personId, reason: "Appeal accepted after checking the evidence." })).ok).toBe(true);
  }
  async function clearBans(personId: string): Promise<void> {
    await db().ban.deleteMany({ where: { personId } });
    await db().modAction.deleteMany({ where: { personId } });
    await db().person.update({ where: { id: personId }, data: { bannedAt: null, banReason: null } });
  }

  test("a person ban takes nothing, blocks spending and the final approval, and lifting it unfreezes the Ore", async () => {
    const owner = await person("frozen");
    await db().ledgerEntry.create({ data: { personId: owner, amountOre: 200, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
    const ship = await project(owner, [], [{ authorId: owner, minutes: 600 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect(await pending(owner, ship.id)).toBe(100);
    await toSecondPass(ship.id);
    try {
      await banPerson(owner);
      // Nothing is taken: the confirmed balance and the pending Ore are where they were.
      expect(await balance(owner)).toBe(200);
      expect(await pendingAnywhere(owner)).toBe(100);
      // Frozen: no spending, and the pending Ore is not confirmed while the ban holds.
      expect(await placeOrder({ personId: owner, lines: [{ itemId: SPEND_ITEM, quantity: 1 }] })).toMatchObject({ ok: false, refusal: { code: "person_unavailable" } });
      const refused = await approve(ship.seq);
      expect(refused).toMatchObject({ status: "error", message: expect.stringContaining("banned") });
      expect(await pending(owner, ship.id)).toBe(100);
      expect(await held(owner, ship.id)).toBe(0);

      // Lifting the ban unfreezes: the ship can be approved, and the Ore is confirmed and spendable.
      await liftBan(owner);
      await toSecondPass(ship.id);
      expect((await approve(ship.seq)).status).toBe("saved");
      expect(await pending(owner, ship.id)).toBe(0);
      expect(await held(owner, ship.id)).toBe(100);
      expect(await balance(owner)).toBe(300);
      expect((await placeOrder({ personId: owner, lines: [{ itemId: SPEND_ITEM, quantity: 1 }] })).ok).toBe(true);
    } finally {
      await clearBans(owner);
    }
  });

  test("a banned teammate's share is frozen with them: the approval waits, and changes requested keep their pending Ore", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    try {
      await banPerson(mate);
      const refused = await approve(ship.seq);
      expect(refused).toMatchObject({ status: "error", message: expect.stringContaining("banned") });
      expect(await held(owner, ship.id)).toBe(0);
      expect(await held(mate, ship.id)).toBe(0);
      // Changes requested: the owner's recommendation is reversed as usual, the banned teammate's is held.
      expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "needs_changes", note: "The README is missing the build steps.", reasonCode: "readme" }))).status).toBe("saved");
      expect(await pending(owner, ship.id)).toBe(0);
      expect(await pending(mate, ship.id)).toBe(50);
    } finally {
      await clearBans(mate);
    }
  });

  test("lifting a teammate's ban lets the team approval through and pays both, with nothing held twice", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    try {
      await banPerson(mate);
      expect(await approve(ship.seq)).toMatchObject({ status: "error", message: expect.stringContaining("banned") });
      await liftBan(mate);
      expect((await approve(ship.seq)).status).toBe("saved");
      expect(await held(owner, ship.id)).toBe(50);
      expect(await held(mate, ship.id)).toBe(50);
      expect(await pendingAnywhere(owner)).toBe(0);
      expect(await pendingAnywhere(mate)).toBe(0);
    } finally {
      await clearBans(mate);
    }
  });

  test("Ore held for a banned teammate through a cancelled cycle is cleared once they are unbanned, and paid once", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, [mate], [{ authorId: owner, minutes: 300 }, { authorId: mate, minutes: 300 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    await toSecondPass(ship.id);
    try {
      await banPerson(mate);
      expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "needs_changes", note: "The README is missing the build steps.", reasonCode: "readme" }))).status).toBe("saved");
      expect(await pending(mate, ship.id)).toBe(50);
      await liftBan(mate);
      // The builder fixes it and re-ships; the next reviewer picks it up.
      await db().project.update({ where: { id: ship.id }, data: { status: "submitted", claimedBy: null, claimedAt: null, claimHeartbeatAt: null, assignedTo: null, reshippedAt: null } });
      expect((await A.pickUpShip(IDLE, form(ship.seq, {}))).status).toBe("saved");
      expect(await pending(mate, ship.id)).toBe(0);
      // The reviewer decides every entry again.
      await db().journalEntry.updateMany({ where: { projectId: ship.id }, data: { reviewAction: "approve-all", keptMinutes: 300 } });
      expect((await approve(ship.seq)).status).toBe("saved");
      await toSecondPass(ship.id);
      expect((await approve(ship.seq)).status).toBe("saved");
      expect(await held(mate, ship.id)).toBe(50);
      expect(await held(owner, ship.id)).toBe(50);
      expect(await pendingAnywhere(mate)).toBe(0);
    } finally {
      await clearBans(mate);
    }
  });

  test("while a teammate is banned their Ore is not clawed back: unship and a correction of their entry wait", async () => {
    const { owner, mate, ship } = await approvedTeam(300, 300);
    try {
      await banPerson(mate);
      const unship = await A.unshipProject(IDLE, form(ship.seq, { reason: REASON }));
      expect(unship).toMatchObject({ status: "error", message: expect.stringContaining("banned") });
      const cut = await A.correctApprovedHours(IDLE, form(ship.seq, { [`hours_${mate}`]: "1", reason: REASON }));
      expect(cut).toMatchObject({ status: "error", message: expect.stringContaining("banned") });
      expect(await held(mate, ship.id)).toBe(50);
      expect(await held(owner, ship.id)).toBe(50);
      expect((await db().project.findUniqueOrThrow({ where: { id: ship.id }, select: { status: true, approvedMinutes: true } }))).toEqual({ status: "approved", approvedMinutes: 600 });
    } finally {
      await clearBans(mate);
    }
  });
});
