// Money and hand-over on the desk against the real database: an approval does not survive an undone shipment, bulk "mark as sent"
// leaves another fulfiller's claim alone and takes more than 100 orders, a staff cancel tells the fulfiller, and a paid cost from an
// undone attempt is not shown. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, mock, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `money-${Date.now().toString(36)}`;

mock.module("next/cache", () => ({ revalidatePath: () => {} }));
process.env.LOADOUT_PII_KEY ??= Buffer.alloc(32, 7).toString("base64");

const { db } = await import("./db");
const orders = await import("./orders-data");
const { commitOrder, addFulfiller } = await import("./fulfilment-data");
const { deskShopOrder } = await import("./fulfilment-desk-data");
const { budgetCents } = await import("./fulfilment-desk");

const people: string[] = [];
const items: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function item(delivery: "parcel" | "digital"): Promise<string> {
  const id = `${RUN}-item-${items.length}`;
  items.push(id);
  await db().shopItem.create({ data: { id, name: "Money test item", kind: "Bench and lab", baseOre: 100, tracks: ["Hardware"], active: true, delivery } });
  await db().shopOptionStock.create({ data: { itemId: id, option: "", stock: 500 } });
  return id;
}

let made = 0;
async function order(buyer: string, itemId: string): Promise<string> {
  made += 1;
  const row = await db().shopOrder.create({
    data: { number: `${RUN}-${made}`, personId: buyer, totalOre: 100, lines: { create: { itemId, quantity: 1, unitOre: 100, baseUnitOre: 100 } } },
    select: { id: true },
  });
  return row.id;
}

describe.skipIf(!HAS_DB)("money and hand-over on the desk", () => {
  afterAll(async () => {
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { actorId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().notification.deleteMany({ where: { personId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().roleGrant.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopOptionStock.deleteMany({ where: { itemId: { in: items } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
  });

  test("an approval and a paid cost end with the shipment that is undone", async () => {
    const [buyer, fulfiller, owner] = [await person("buyer"), await person("fulfiller"), await person("owner")];
    expect((await addFulfiller(owner, fulfiller, "Joining the fulfilment team for the test.")).ok).toBe(true);
    const id = await order(buyer, await item("parcel"));
    const over = budgetCents(100) + 500;
    expect((await commitOrder(id, fulfiller, false)).ok).toBe(true);
    expect((await orders.flagOrder(id, fulfiller, "Cheapest listing found is above the budget.")).ok).toBe(true);
    expect((await orders.clearOrderFlag(id, owner, "Approved for this one purchase.", over)).ok).toBe(true);
    expect((await orders.packOrder(id, fulfiller, { costCents: over }, false)).ok).toBe(true);
    expect((await orders.shipOrder(id, fulfiller, { trackingNumber: "EX1" }, false)).ok).toBe(true);
    await Bun.sleep(5);
    expect((await orders.unfulfilOrder(id, owner, "The parcel never left the shop.")).ok).toBe(true);
    // The item may already be with the buyer, so they cannot take the Ore back themselves.
    expect(await orders.cancelOrder(id, buyer)).toMatchObject({ ok: false, code: "sent_before" });

    const { number } = await db().shopOrder.findUniqueOrThrow({ where: { id }, select: { number: true } });
    expect(await deskShopOrder(number, { personId: owner, isOwner: true })).toMatchObject({ paidCents: null, approvedCents: null });
    expect(await orders.packOrder(id, fulfiller, { costCents: over }, false)).toMatchObject({ ok: false, code: "over_budget" });
  });

  test("bulk mark as sent leaves another fulfiller's order alone and takes more than 100", async () => {
    const [buyer, holder, owner] = [await person("buyer"), await person("Holder"), await person("owner")];
    const grant = await item("digital");
    const held = await order(buyer, grant);
    await db().fulfiller.create({ data: { personId: holder, addedById: owner } });
    await db().fulfillmentCommitment.create({ data: { orderId: held, fulfillerId: holder } });
    const free: string[] = [];
    for (let index = 0; index < 101; index += 1) free.push(await order(buyer, grant));

    const result = await orders.markSentElsewhere([held, ...free], owner, "Sent by email from the provider.");
    expect(result).toMatchObject({ ok: true, sent: 101, skipped: 1 });
    if (result.ok) expect(result.reasons[0]).toContain(`claimed by Holder ${RUN}`);
    expect((await db().shopOrder.findUniqueOrThrow({ where: { id: held }, select: { status: true } })).status).toBe("placed");
  }, 60_000);

  test("a staff cancel tells the fulfiller who bought it", async () => {
    const [buyer, fulfiller, owner] = [await person("buyer"), await person("fulfiller"), await person("owner")];
    const id = await order(buyer, await item("parcel"));
    await db().fulfiller.create({ data: { personId: fulfiller, addedById: owner } });
    await db().fulfillmentCommitment.create({ data: { orderId: id, fulfillerId: fulfiller } });
    expect((await orders.packOrder(id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await orders.cancelOrderAsStaff(id, owner, "packed", "The supplier cannot deliver there.")).ok).toBe(true);

    const told = await db().notification.findMany({ where: { personId: fulfiller }, select: { body: true } });
    expect(told.map((row) => row.body).join()).toContain("cancel the supplier order or keep the item");
  });
});
