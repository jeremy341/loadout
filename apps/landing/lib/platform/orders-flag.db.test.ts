// An over-budget flag against the real database: a flag set after packing must stop the shipment and its payout. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `orders-flag-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { clearOrderFlag, flagOrder, packOrder, placeOrder, shipOrder } = await import("./orders-data");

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
    expect(await clearOrderFlag(orderId, owner, "Budget checked and approved by the owner.", 9000)).toEqual({ ok: true });
    expect(await shipOrder(orderId, fulfiller, { trackingNumber: "TRACK-1234567890" }, false)).toEqual({ ok: true });
    expect(await statusOf(orderId)).toBe("shipped");
    expect(await payouts(fulfiller)).toBe(1);
  });

  test("an owner who holds the order or flagged it cannot approve the flag", async () => {
    const { orderId, fulfiller, owner } = await claimedOrder();
    // The owner takes the claim over and flags it themselves.
    await db().fulfillmentCommitment.updateMany({ where: { orderId, fulfillerId: fulfiller }, data: { doneAt: new Date() } });
    await db().fulfiller.create({ data: { personId: owner, addedById: owner } });
    await db().fulfillmentCommitment.create({ data: { orderId, fulfillerId: owner } });
    expect(await flagOrder(orderId, owner, "The real price came in well over the budget for this item.")).toEqual({ ok: true });
    expect(await clearOrderFlag(orderId, owner, "Approving my own flag.", 9000)).toMatchObject({ ok: false, code: "own_flag" });
    // Another owner can.
    const second = await person("owner2");
    expect(await clearOrderFlag(orderId, second, "Budget checked and approved by the owner.", 9000)).toEqual({ ok: true });
  });

  test("a discounted order may be bought up to the items' price before the discount", async () => {
    const { orderId, fulfiller } = await claimedOrder();
    // As if the builder had 40% off: they paid 60 Ore a unit for the 100 Ore item, 120 Ore for two.
    expect((await db().shopOrderLine.findFirstOrThrow({ where: { orderId } })).baseUnitOre).toBe(100);
    await db().shopOrderLine.updateMany({ where: { orderId }, data: { unitOre: 60 } });
    await db().shopOrder.update({ where: { id: orderId }, data: { totalOre: 120 } });
    // $87.00 for two 100 Ore items: over the $52.20 the discounted Ore would allow, within the $87.00 the items cost.
    expect(await packOrder(orderId, fulfiller, { supplier: "Shop", costCents: 8700 }, false)).toEqual({ ok: true });
  });
});
