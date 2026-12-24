import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { acknowledgeGuidelines, grantAgeException, listAgeExceptions, reviewerPayoutTotalsFromDb } from "./records-data";
import { settledOrBlocked } from "./lock-waits.test-helper";

const REVIEWER_ID = `audit-payout-${Date.now().toString(36)}`;
const ROW_COUNT = 200;
const where = { status: { in: ["paid", "pending"] } };

describe.skipIf(!process.env.DATABASE_URL)("reviewer payout aggregation database behavior", () => {
  afterAll(async () => {
    await db().reviewPayout.deleteMany({ where: { reviewerId: REVIEWER_ID } });
  });

  test("returns grouped totals while transferring two rows for a 200-row fixture", async () => {
    const beforeRows = await db().reviewPayout.findMany({ select: { reviewerId: true, status: true, amountOre: true } });
    const beforeGroups = await db().reviewPayout.groupBy({ by: ["reviewerId", "status"], where, _sum: { amountOre: true } });
    await db().reviewPayout.createMany({
      data: Array.from({ length: ROW_COUNT }, (_, index) => ({
        id: `${REVIEWER_ID}-${index}`,
        reviewerId: REVIEWER_ID,
        projectId: null,
        kind: "audit-fixture",
        amountOre: index < ROW_COUNT / 2 ? 2 : 3,
        status: index < ROW_COUNT / 2 ? "paid" : "pending",
      })),
    });

    const allRows = await db().reviewPayout.findMany({ select: { reviewerId: true, status: true, amountOre: true } });
    const groups = await db().reviewPayout.groupBy({ by: ["reviewerId", "status"], where, _sum: { amountOre: true } });
    const totals = await reviewerPayoutTotalsFromDb();

    expect(allRows.length - beforeRows.length).toBe(ROW_COUNT);
    expect(groups.length - beforeGroups.length).toBe(2);
    expect(totals.get(REVIEWER_ID)).toEqual({
      paidOre: 200,
      pendingOre: 300,
      paidUsdCents: 8700,
      pendingUsdCents: 13050,
    });
  });
});

const HANDLE = `age-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const JUSTIFICATION = "Race test: builder shipped before turning nineteen.";
let personId = "";

describe.skipIf(!process.env.DATABASE_URL)("age exception database writes", () => {
  beforeAll(async () => {
    const person = await db().person.create({
      data: {
        email: `${HANDLE}@example.test`,
        displayName: "Age exception race test",
        handle: HANDLE,
      },
      select: { id: true },
    });
    personId = person.id;
  });

  afterAll(async () => {
    if (!personId) return;
    await db().ageException.deleteMany({ where: { personId } });
    await db().auditEvent.deleteMany({ where: { action: "age_exception.grant", targetId: personId } });
    await db().person.deleteMany({ where: { id: personId } });
  });

  test("concurrent grants for one builder create one exception and one audit event", async () => {
    const results = await Promise.allSettled([
      grantAgeException(HANDLE, JUSTIFICATION, personId),
      grantAgeException(HANDLE, JUSTIFICATION, personId),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);

    const [exceptions, audits] = await Promise.all([
      db().ageException.findMany({ where: { personId } }),
      db().auditEvent.findMany({ where: { action: "age_exception.grant", targetId: personId } }),
    ]);
    expect(exceptions).toHaveLength(1);
    expect(audits).toHaveLength(1);
  });
});

const ACK_PERSON = `audit-ack-${Date.now().toString(36)}`;

describe.skipIf(!process.env.DATABASE_URL)("guidelines acknowledgement database writes", () => {
  afterAll(async () => {
    await db().guidelinesAck.deleteMany({ where: { personId: ACK_PERSON } });
    await db().auditEvent.deleteMany({ where: { action: "guidelines.acknowledge", targetId: ACK_PERSON } });
  });

  test("a second press racing the first writes nothing and does not throw", async () => {
    let pending: Promise<void> | undefined;
    await db().$transaction(async (tx) => {
      // The first press has written its row but not committed when the second arrives.
      await tx.guidelinesAck.create({ data: { personId: ACK_PERSON, version: "1" } });
      pending = acknowledgeGuidelines(ACK_PERSON, "1");
      await settledOrBlocked(pending);
    });
    await pending;
    expect(await db().guidelinesAck.count({ where: { personId: ACK_PERSON } })).toBe(1);
    expect(await db().auditEvent.count({ where: { action: "guidelines.acknowledge", targetId: ACK_PERSON } })).toBe(0);

    await acknowledgeGuidelines(ACK_PERSON, "2");
    await acknowledgeGuidelines(ACK_PERSON, "2");
    expect(await db().guidelinesAck.count({ where: { personId: ACK_PERSON } })).toBe(2);
    expect(await db().auditEvent.count({ where: { action: "guidelines.acknowledge", targetId: ACK_PERSON } })).toBe(1);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("an age exception for one ship", () => {
  const handle = `age-ship-${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  const people: string[] = [];
  let seq = 0;

  beforeAll(async () => {
    for (const name of [handle, `${handle}-x`]) {
      people.push((await db().person.create({ data: { email: `${name}@example.test`, displayName: name, handle: name }, select: { id: true } })).id);
    }
    seq = (await db().project.create({ data: { ownerId: people[0], title: "Age exception ship" }, select: { seq: true } })).seq;
  });

  afterAll(async () => {
    await db().ageException.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { action: "age_exception.grant", targetId: { in: people } } });
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("takes the ship number the desk shows, and shows it back", async () => {
    const other = await grantAgeException(`${handle}-x`, JUSTIFICATION, people[0], `#${seq}`).then(() => "", (error: Error) => error.message);
    expect(other).toContain("belongs to someone else");
    await grantAgeException(handle, JUSTIFICATION, people[1], `#${seq}`);
    expect((await listAgeExceptions()).find((row) => row.handle === handle)?.ship).toBe(`#${seq}`);
  });
});
