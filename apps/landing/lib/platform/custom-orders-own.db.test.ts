// Nobody decides their own Custom Order: an owner who asked for one cannot quote it, ask for changes or decline it (21 Dec 2026).
// Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `custom-own-${Date.now().toString(36)}`;
const ENV = { ...process.env, LOADOUT_CUSTOM_ORDERS_ENABLED: "on" };

const { db } = await import("./db");
const { declineCustomOrder, issueCustomOrderQuote, requestCustomOrderChanges } = await import("./custom-orders-data");

describe.skipIf(!HAS_DB)("a Custom Order decided by its own requester", () => {
  const people: string[] = [];
  const orders: string[] = [];
  afterAll(async () => {
    await db().customOrder.deleteMany({ where: { id: { in: orders } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("is refused for a quote, a change request and a decline", async () => {
    const owner = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: `Owner ${RUN}` }, select: { id: true } });
    people.push(owner.id);
    const order = await db().customOrder.create({ data: { personId: owner.id, itemName: "Bench supply", status: "submitted" }, select: { id: true } });
    orders.push(order.id);
    const quote = await issueCustomOrderQuote(order.id, owner.id, {
      exactItem: "Bench power supply",
      baseOre: "400",
      tracks: ["Hardware"],
      discountNote: "No track discount applies here.",
      requisitionEligible: false,
      requisitionNote: "No Requisition applies here.",
      deliveryTerms: "Delivered within four weeks.",
    }, ENV);
    expect(quote).toMatchObject({ ok: false, code: "own_order" });
    expect(await requestCustomOrderChanges(order.id, owner.id, "Please add the exact model number.", ENV)).toMatchObject({ ok: false, code: "own_order" });
    expect(await declineCustomOrder(order.id, owner.id, "Not something LOADOUT buys.", ENV)).toMatchObject({ ok: false, code: "own_order" });
    expect((await db().customOrder.findUnique({ where: { id: order.id }, select: { status: true } }))?.status).toBe("submitted");
  });
});
