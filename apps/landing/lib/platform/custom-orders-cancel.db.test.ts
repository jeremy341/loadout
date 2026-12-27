// An owner cancels an accepted Custom Order we cannot buy: the Ore and the Requisition go back, once.
// Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `custom-cancel-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { cancelCustomOrder } = await import("./custom-fulfilment-data");

describe.skipIf(!HAS_DB)("cancelling an accepted Custom Order", () => {
  const people: string[] = [];
  const orders: string[] = [];
  afterAll(async () => {
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().customOrder.deleteMany({ where: { id: { in: orders } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  const person = async (name: string) => {
    const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name }, select: { id: true } });
    people.push(row.id);
    return row.id;
  };

  test("refunds the Ore, gives back one Requisition, and only once", async () => {
    const [buyer, owner] = [await person("buyer"), await person("owner")];
    const order = await db().customOrder.create({ data: { personId: buyer, itemName: "Bench supply", status: "accepted", claimedById: owner, shipTo: "sealed" }, select: { id: true } });
    orders.push(order.id);
    const quote = await db().customOrderQuote.create({
      data: { orderId: order.id, version: 1, exactItem: "Bench supply", baseOre: 500, tracks: ["Hardware"], discountPercent: 0, priceWithoutRequisitionOre: 500, requisitionEligible: true, priceWithRequisitionOre: 450, discountNote: "None.", requisitionNote: "Allowed.", deliveryTerms: "Four weeks.", createdById: owner },
      select: { id: true },
    });
    await db().customOrderAcceptance.create({ data: { customOrderId: order.id, personId: buyer, quoteId: quote.id, totalOre: 450, requisitionTrack: "Hardware" } });
    await db().requisitionUse.createMany({ data: [{ personId: buyer, track: "Hardware" }, { personId: buyer, track: "Tools" }] });

    const reason = "The supplier stopped selling it.";
    expect(await cancelCustomOrder(order.id, buyer, reason)).toMatchObject({ ok: false, code: "own_order" });
    expect(await cancelCustomOrder(order.id, owner, "")).toMatchObject({ ok: false, code: "reason_required" });
    expect(await cancelCustomOrder(order.id, owner, reason)).toEqual({ ok: true });
    expect(await cancelCustomOrder(order.id, owner, reason)).toMatchObject({ ok: false, code: "wrong_status" });

    const refunds = await db().ledgerEntry.findMany({ where: { personId: buyer, kind: "shop_refund" }, select: { amountOre: true, status: true } });
    expect(refunds).toEqual([{ amountOre: 450, status: "confirmed" }]);
    expect((await db().requisitionUse.findMany({ where: { personId: buyer }, select: { track: true } })).map((use) => use.track)).toEqual(["Tools"]);
    expect(await db().customOrder.findUnique({ where: { id: order.id }, select: { status: true, claimedById: true, shipTo: true } })).toEqual({ status: "cancelled", claimedById: null, shipTo: null });
  });
});
