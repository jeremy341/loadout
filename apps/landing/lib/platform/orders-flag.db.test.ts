// An over-budget flag against the real database: a flag set after packing must stop the shipment and its payout, and a flag on a
// new order must stop a grant. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `orders-flag-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { clearOrderFlag, flagOrder, grantOrder, packOrder, placeOrder, shipOrder } = await import("./orders-data");

const people: string[] = [];
const items: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

// A buyer with an order placed for a fixture item (its own stock, so nothing shared is touched), and a fulfiller holding the claim.
async function claimedOrder(kind = "Bench and lab"): Promise<{ orderId: string; buyer: string; fulfiller: string; owner: string }> {
  const [buyer, fulfiller, owner] = [await person("buyer"), await person("fulfiller"), await person("owner")];
  const itemId = `${RUN}-item-${items.length}`;
  items.push(itemId);
  await db().shopItem.create({ data: { id: itemId, name: "Flag test item", kind, baseOre: 100, tracks: ["Hardware"], active: true } });
  await db().shopOptionStock.create({ data: { itemId, option: "", stock: 5 } });
  await db().ledgerEntry.create({ data: { personId: buyer, amountOre: 1_000, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
  const placed = await placeOrder({ personId: buyer, lines: [{ itemId, quantity: 2 }] });
  if (!placed.ok) throw new Error(`order not placed: ${placed.refusal.code}`);
  await db().fulfiller.create({ data: { personId: fulfiller, addedById: owner } });
  await db().fulfillmentCommitment.create({ data: { orderId: placed.orderId, fulfillerId: fulfiller } });
  return { orderId: placed.orderId, buyer, fulfiller, owner };
}

const payouts = (personId: string) => db().ledgerEntry.count({ where: { personId, kind: "fulfilment_payout" } });
const statusOf = async (orderId: string) => (await db().shopOrder.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })).status;

describe.skipIf(!HAS_DB)("over-budget flag against the database", () => {
  afterAll(async () => {
    if (!HAS_DB) return;
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    // Accounting rows are kept on person delete (restrict), so the test clears them before the people.
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
  });

  test("a flag set after packing stops the shipment, and the fulfiller is not paid", async () => {
    const { orderId, fulfiller, owner } = await claimedOrder();
    expect(await packOrder(orderId, fulfiller, { supplier: "Shop", costCents: 1200 }, false)).toEqual({ ok: true });
    expect(await flagOrder(orderId, fulfiller, "The real price came in well over the budget for this item.")).toEqual({ ok: true });

    const shipped = await shipOrder(orderId, fulfiller, { trackingNumber: "TRACK-1234567890" }, false);
    expect(shipped).toMatchObject({ ok: false, code: "flagged" });
    expect(await statusOf(orderId)).toBe("packed");
    expect(await payouts(fulfiller)).toBe(0);

    // Once an owner clears the flag, the shipment goes through and pays once.
    expect(await clearOrderFlag(orderId, owner, "Budget checked and approved by the owner.")).toEqual({ ok: true });
    expect(await shipOrder(orderId, fulfiller, { trackingNumber: "TRACK-1234567890" }, false)).toEqual({ ok: true });
    expect(await statusOf(orderId)).toBe("shipped");
    expect(await payouts(fulfiller)).toBe(1);
  });

  test("a flagged new order cannot be sent as a grant", async () => {
    const { orderId, fulfiller } = await claimedOrder("Grant");
    expect(await flagOrder(orderId, fulfiller, "The grant amount is over the budget agreed for it.")).toEqual({ ok: true });
    const granted = await grantOrder(orderId, fulfiller, { grantRef: "GRANT-REF-12345" }, false);
    expect(granted).toMatchObject({ ok: false, code: "flagged" });
    expect(await statusOf(orderId)).toBe("placed");
    expect(await payouts(fulfiller)).toBe(0);
  });
});
