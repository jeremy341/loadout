// Accounting history outlives an account (docs/development/erasure-inventory.md). Erasure keeps the Person as a tombstone, so its
// ledger, order, requisition, fulfiller and commitment rows stay with their identifying fields cleared. The five foreign keys to
// those rows refuse a hard delete of the Person (or of the Fulfiller) instead of cascading the history away
// (prisma/migrations/20261214130000_keep_accounting_rows_on_person_delete). Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `accounting-rows-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { completeErasureRequest } = await import("./privacy-erasure");

const people: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({
    data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}`, handle: `${RUN}-${people.length}` },
    select: { id: true },
  });
  people.push(row.id);
  return row.id;
}

// A builder who has spent and earned Ore, placed an order that shipped, used a requisition, and fulfilled someone else's order.
async function accountWithHistory() {
  const builder = await person("builder");
  const buyer = await person("buyer");
  await db().ledgerEntry.create({
    data: { personId: builder, amountOre: 120, status: "confirmed", kind: "approved_hours", reason: "Approved: private project", confirmedAt: new Date() },
  });
  const own = await db().shopOrder.create({
    data: { personId: builder, number: `${RUN}-OWN-${builder}`, totalOre: 80, status: "shipped", region: "private region", trackingNumber: "TRACK-1", carrier: "Carrier", supplier: "Supplier" },
  });
  await db().requisitionUse.create({ data: { personId: builder, orderId: own.id, track: "Tools" } });
  const theirs = await db().shopOrder.create({ data: { personId: buyer, number: `${RUN}-THEIRS-${buyer}`, totalOre: 50, status: "packed" } });
  await db().fulfiller.create({ data: { personId: builder, addedById: buyer, alertsOn: true } });
  await db().fulfillmentCommitment.create({ data: { orderId: theirs.id, fulfillerId: builder } });
  return { builder, own, theirs };
}

async function historyOf(personId: string) {
  return {
    ledger: await db().ledgerEntry.findMany({ where: { personId }, select: { amountOre: true, status: true, kind: true, reason: true } }),
    orders: await db().shopOrder.findMany({ where: { personId }, select: { number: true, totalOre: true, status: true, region: true, trackingNumber: true, carrier: true, supplier: true } }),
    requisitions: await db().requisitionUse.count({ where: { personId } }),
    fulfiller: await db().fulfiller.findUnique({ where: { personId }, select: { alertsOn: true } }),
    commitments: await db().fulfillmentCommitment.count({ where: { fulfillerId: personId } }),
  };
}

// The Prisma error code a write fails with, or "ok" when it succeeds. P2003 is a foreign key refusing the change.
async function outcome(write: PromiseLike<unknown>): Promise<string> {
  try {
    await write;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}

async function erase(personId: string): Promise<void> {
  const now = new Date();
  const request = await db().erasureRequest.create({
    data: { personId, status: "requested", requestedAt: new Date(now.getTime() - 60 * 86_400_000), scheduledFor: new Date(now.getTime() - 86_400_000) },
  });
  try {
    const done = await completeErasureRequest(
      { requestId: request.id, now, graceDays: 0 },
      { removeMedia: async () => {}, revokeHackatime: async () => {} },
    );
    expect(done).toBe(true);
  } finally {
    await db().erasureRequest.deleteMany({ where: { id: request.id } });
  }
}

describe.skipIf(!HAS_DB)("accounting rows outlive a person", () => {
  afterAll(async () => {
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("erasure keeps the ledger, orders, requisitions and fulfilment rows and clears what identifies the person", async () => {
    const { builder } = await accountWithHistory();

    await erase(builder);

    const tombstone = await db().person.findUniqueOrThrow({ where: { id: builder }, select: { email: true, displayName: true, handle: true } });
    expect(tombstone.displayName).toBe("Deleted account");
    expect(tombstone.handle).toBeNull();
    expect(tombstone.email).toEndWith("@invalid.invalid");

    const history = await historyOf(builder);
    expect(history.ledger).toEqual([{ amountOre: 120, status: "confirmed", kind: "approved_hours", reason: "Account erased" }]);
    expect(history.orders).toEqual([
      { number: `${RUN}-OWN-${builder}`, totalOre: 80, status: "shipped", region: null, trackingNumber: null, carrier: null, supplier: null },
    ]);
    expect(history.requisitions).toBe(1);
    expect(history.fulfiller).toEqual({ alertsOn: false });
    expect(history.commitments).toBe(1);
  });

  test("a hard delete of a person with accounting history is refused and removes nothing", async () => {
    const { builder } = await accountWithHistory();
    const before = await historyOf(builder);

    expect(await outcome(db().person.delete({ where: { id: builder } }))).toBe("P2003");

    expect(await db().person.count({ where: { id: builder } })).toBe(1);
    expect(await historyOf(builder)).toEqual(before);
  });

  test("each accounting relation on its own blocks the delete", async () => {
    const ledgerOnly = await person("ledger-only");
    await db().ledgerEntry.create({ data: { personId: ledgerOnly, amountOre: 5, status: "confirmed", kind: "dev_seed", reason: "Test" } });
    const orderOnly = await person("order-only");
    await db().shopOrder.create({ data: { personId: orderOnly, number: `${RUN}-ORDER-ONLY`, totalOre: 5 } });
    const requisitionOnly = await person("requisition-only");
    await db().requisitionUse.create({ data: { personId: requisitionOnly, track: "Hardware" } });
    const fulfillerOnly = await person("fulfiller-only");
    await db().fulfiller.create({ data: { personId: fulfillerOnly, addedById: "system" } });

    for (const id of [ledgerOnly, orderOnly, requisitionOnly, fulfillerOnly]) {
      expect(await outcome(db().person.delete({ where: { id } }))).toBe("P2003");
    }
    expect(await db().person.count({ where: { id: { in: [ledgerOnly, orderOnly, requisitionOnly, fulfillerOnly] } } })).toBe(4);
  });

  test("a fulfiller with commitments cannot be deleted, so the fulfilment record stays", async () => {
    const { builder } = await accountWithHistory();

    expect(await outcome(db().fulfiller.delete({ where: { personId: builder } }))).toBe("P2003");

    expect(await db().fulfillmentCommitment.count({ where: { fulfillerId: builder } })).toBe(1);
  });
});
