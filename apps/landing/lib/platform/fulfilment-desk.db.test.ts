// The fulfilment desk's data paths against the real database: the sealed address is stored with the order and gone once it is delivered
// or cancelled, the over-budget check on Ordered, and the roster as role grants. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `desk-${Date.now().toString(36)}`;
const ITEM = "cable-kit";
const SEALED = "enc:v1:sealed-address-for-test";

mock.module("next/cache", () => ({ revalidatePath: () => {} }));

const { db } = await import("./db");
const { placeOrder, packOrder, advanceOrder, shipOrder, cancelOrder, cancelOrderAsStaff, flagOrder, clearOrderFlag } = await import("./orders-data");
const { addFulfiller, removeFulfiller, commitOrder, unclaimOrder } = await import("./fulfilment-data");
const { budgetCents, labelView } = await import("./fulfilment-desk");
const { deskShopOrder } = await import("./fulfilment-desk-data");
const { seedShopFromStatic } = await import("./shop-data");
const { createSponsorGuest } = await import("./sponsor-account");
const { completeErasureRequest } = await import("./privacy-erasure");

const people: string[] = [];
let savedStock: number | null = null;

async function person(name: string, balance = 0): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  // A claim re-reads the grant, so the people these tests treat as fulfillers need one.
  if (name === "fulfiller" || name === "other" || name === "leaver") await db().roleGrant.create({ data: { personId: row.id, role: "fulfiller" } });
  if (balance) await db().ledgerEntry.create({ data: { personId: row.id, amountOre: balance, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
  return row.id;
}

async function order(buyer: string): Promise<{ id: string; totalOre: number }> {
  const placed = await placeOrder({ personId: buyer, lines: [{ itemId: ITEM, quantity: 1 }], shipTo: SEALED });
  if (!placed.ok) throw new Error(`placeOrder refused: ${placed.refusal.message}`);
  return { id: placed.orderId, totalOre: placed.totalOre };
}

const shipToOf = async (id: string) => (await db().shopOrder.findUniqueOrThrow({ where: { id }, select: { shipTo: true } })).shipTo;
const openClaims = (id: string) => db().fulfillmentCommitment.count({ where: { orderId: id, doneAt: null } });

describe.skipIf(!HAS_DB)("the fulfilment desk against the database", () => {
  beforeAll(async () => {
    await seedShopFromStatic();
    savedStock = (await db().shopOptionStock.findFirst({ where: { itemId: ITEM, option: "" }, select: { stock: true } }))?.stock ?? null;
    await db().shopOptionStock.updateMany({ where: { itemId: ITEM, option: "" }, data: { stock: 1000 } });
  });

  afterAll(async () => {
    if (savedStock !== null) await db().shopOptionStock.updateMany({ where: { itemId: ITEM, option: "" }, data: { stock: savedStock } });
    await db().requisitionUse.deleteMany({ where: { personId: { in: people } } });
    // Accounting rows are kept on person delete (restrict), so the test clears the fulfiller rows and commitments before the people.
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().erasureRequest.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("the sealed address goes onto the order, and is cleared when the order is delivered", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("fulfiller");
    const owner = await person("owner");
    const placed = await order(buyer);
    expect(await shipToOf(placed.id)).toBe(SEALED);

    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);
    expect((await packOrder(placed.id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await shipOrder(placed.id, fulfiller, { trackingNumber: "EX1" }, false)).ok).toBe(true);
    expect(await shipToOf(placed.id)).toBe(SEALED);
    expect((await advanceOrder(placed.id, owner, "delivered", true)).ok).toBe(true);
    expect(await shipToOf(placed.id)).toBeNull();
  });

  test("a shipped order cannot be claimed again, so a second fulfiller never sees the buyer's address", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("fulfiller");
    const other = await person("other");
    const placed = await order(buyer);
    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);
    expect((await packOrder(placed.id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await shipOrder(placed.id, fulfiller, { trackingNumber: "EX2" }, false)).ok).toBe(true);
    // Shipping closed the claim and the address stays on the order until delivery.
    expect(await openClaims(placed.id)).toBe(0);
    expect(await shipToOf(placed.id)).toBe(SEALED);
    expect(await commitOrder(placed.id, other, false)).toMatchObject({ ok: false, message: "This order is shipped, so nobody can take it." });
    expect(await openClaims(placed.id)).toBe(0);
  });

  test("the label is for the claimer or an owner; to anyone else the order does not exist", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("fulfiller");
    const other = await person("other");
    const placed = await order(buyer);
    const { number } = await db().shopOrder.findUniqueOrThrow({ where: { id: placed.id }, select: { number: true } });
    const viewFor = async (personId: string, isOwner = false) => {
      const found = await deskShopOrder(number, { personId, isOwner });
      return labelView(found && { stage: found.stage, canSee: found.canSeeBuyer, hasAddress: found.shipTo !== null, noParcel: found.noParcel });
    };

    expect(await viewFor(fulfiller)).toBe("not_found");
    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);
    // The sealed text in this test is not a real address, so the allowed viewer is told there is none.
    expect(await viewFor(fulfiller)).toBe("unavailable");
    expect(await viewFor(other)).toBe("not_found");
    expect(await viewFor(buyer)).toBe("not_found");
    expect(await viewFor(other, true)).toBe("unavailable");
    expect((await packOrder(placed.id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);
    expect((await shipOrder(placed.id, fulfiller, { trackingNumber: "EX3" }, false)).ok).toBe(true);
    // Shipping closed the claim, and the address went with it.
    expect(await viewFor(fulfiller)).toBe("not_found");
    expect(await viewFor(other, true)).toBe("unavailable");
  });

  test("a buyer cannot cancel a claimed order; once released they can, and the address is cleared", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("fulfiller");
    const placed = await order(buyer);
    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);
    expect(await openClaims(placed.id)).toBe(1);
    expect(await cancelOrder(placed.id, buyer)).toMatchObject({ ok: false, code: "claimed" });
    expect(await shipToOf(placed.id)).toBe(SEALED);
    expect((await unclaimOrder(placed.id, fulfiller, false)).ok).toBe(true);
    expect((await cancelOrder(placed.id, buyer)).ok).toBe(true);
    expect(await shipToOf(placed.id)).toBeNull();
    expect(await openClaims(placed.id)).toBe(0);
  });

  test("erasing a fulfiller releases the orders they had not bought, so the buyer can cancel again", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("leaver");
    const placed = await order(buyer);
    const bought = await order(buyer);
    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);
    expect((await commitOrder(bought.id, fulfiller, false)).ok).toBe(true);
    expect((await packOrder(bought.id, fulfiller, { costCents: 1 }, false)).ok).toBe(true);

    const due = new Date(Date.now() - 60 * 86_400_000);
    const request = await db().erasureRequest.create({ data: { personId: fulfiller, status: "requested", requestedAt: due, scheduledFor: due } });
    expect(await completeErasureRequest({ requestId: request.id, now: new Date() })).toBe(true);

    expect(await openClaims(placed.id)).toBe(0);
    expect((await cancelOrder(placed.id, buyer)).ok).toBe(true);
    // A bought order stays with its holder, as when a fulfiller releases one: a lead takes it over.
    expect(await openClaims(bought.id)).toBe(1);
  });

  test("a staff cancel clears the address", async () => {
    const buyer = await person("buyer", 10_000);
    const owner = await person("owner");
    const placed = await order(buyer);
    expect(await cancelOrderAsStaff(placed.id, owner, "placed", "too short")).toMatchObject({ ok: false, code: "reason_required" });
    expect((await cancelOrderAsStaff(placed.id, owner, "placed", "The supplier no longer sells this.")).ok).toBe(true);
    expect(await shipToOf(placed.id)).toBeNull();
    expect((await db().shopOrder.findUniqueOrThrow({ where: { id: placed.id }, select: { cancelReason: true } })).cancelReason).toBe("The supplier no longer sells this.");
  });

  test("Ordered over the budget is refused, refused again while flagged, and goes through once an owner approves", async () => {
    const buyer = await person("buyer", 10_000);
    const fulfiller = await person("fulfiller");
    const owner = await person("owner");
    const placed = await order(buyer);
    const over = budgetCents(placed.totalOre) + 100;
    expect((await commitOrder(placed.id, fulfiller, false)).ok).toBe(true);

    expect(await packOrder(placed.id, fulfiller, { costCents: over }, false)).toMatchObject({ ok: false, code: "over_budget" });
    expect((await flagOrder(placed.id, fulfiller, "Cheapest listing found is above the budget.")).ok).toBe(true);
    expect(await packOrder(placed.id, fulfiller, { costCents: 1 }, false)).toMatchObject({ ok: false, code: "flagged" });
    expect((await clearOrderFlag(placed.id, owner, "Approved: the only supplier that ships there.", over)).ok).toBe(true);
    // Only up to the approved amount; a dearer price is flagged again.
    expect(await packOrder(placed.id, fulfiller, { costCents: over + 1 }, false)).toMatchObject({ ok: false, code: "over_budget" });
    expect((await flagOrder(placed.id, fulfiller, "The price went up again while we waited.")).ok).toBe(true);
    expect((await clearOrderFlag(placed.id, owner, "Approved the new price as well.", over + 1)).ok).toBe(true);
    expect((await packOrder(placed.id, fulfiller, { costCents: over + 1 }, false)).ok).toBe(true);
    expect((await db().shopOrder.findUniqueOrThrow({ where: { id: placed.id }, select: { status: true } })).status).toBe("packed");
  });

  test("the roster is the role grant: added once, and not removed while they hold an open claim", async () => {
    const buyer = await person("buyer", 10_000);
    const owner = await person("owner");
    const helper = await person("helper");
    const reason = "Joining the fulfilment team for the pilot.";
    expect((await addFulfiller(owner, helper, reason)).ok).toBe(true);
    expect((await addFulfiller(owner, helper, reason)).ok).toBe(false);
    expect(await db().roleGrant.count({ where: { personId: helper, role: "fulfiller" } })).toBe(1);

    const placed = await order(buyer);
    expect((await commitOrder(placed.id, helper, false)).ok).toBe(true);
    const refused = await removeFulfiller(owner, helper, "Leaving the fulfilment team.");
    expect(refused.ok).toBe(false);
    expect((await cancelOrderAsStaff(placed.id, owner, "placed", "Cancelled to end the test order.")).ok).toBe(true);
    expect((await removeFulfiller(owner, helper, "Leaving the fulfilment team.")).ok).toBe(true);
    expect(await db().roleGrant.count({ where: { personId: helper, role: "fulfiller" } })).toBe(0);
  });

  test("a sponsor guest cannot be made a fulfiller", async () => {
    const owner = await person("owner");
    const guest = await createSponsorGuest();
    people.push(guest);
    expect(await addFulfiller(owner, guest, "Joining the fulfilment team for the pilot.")).toEqual({ ok: false, message: "That person cannot be a fulfiller." });
    expect(await db().roleGrant.count({ where: { personId: guest, role: "fulfiller" } })).toBe(0);
  });
});
