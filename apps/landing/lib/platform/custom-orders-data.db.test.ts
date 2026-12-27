import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { orderAlertDedupe } from "./bot/order-alerts";
import { acceptCustomOrder, customOrderEligibilityForPerson, customOrderRequisitionsForPerson, submitCustomOrder } from "./custom-orders-data";
import { parseDeskFilters } from "./fulfilment-desk";
import { listDeskRows } from "./fulfilment-desk-data";

const RUN = `audit-custom-progress-${Date.now().toString(36)}`;
const TRACKS = ["Tools", "Systems", "Compute", "Hardware"] as const;
const PROJECT_COUNT = 200;
let personId = "";
let spendingPersonId = "";
const customOrderIds: string[] = [];

async function createQuotedOrder(ownerId: string): Promise<{ orderId: string; quoteId: string }> {
  const order = await db().customOrder.create({ data: { personId: ownerId, itemName: "Audit test item", status: "quoted" }, select: { id: true } });
  const quote = await db().customOrderQuote.create({
    data: {
      orderId: order.id,
      version: 1,
      exactItem: "Audit test item",
      baseOre: 400,
      tracks: ["Compute"],
      discountPercent: 0,
      priceWithoutRequisitionOre: 400,
      requisitionEligible: false,
      priceWithRequisitionOre: 400,
      discountNote: "No track discount applies.",
      requisitionNote: "No Requisition applies.",
      deliveryTerms: "Test only; no fulfillment is arranged.",
      createdById: ownerId,
    },
    select: { id: true },
  });
  await db().customOrder.update({ where: { id: order.id }, data: { currentQuoteId: quote.id } });
  customOrderIds.push(order.id);
  return { orderId: order.id, quoteId: quote.id };
}

describe.skipIf(!process.env.DATABASE_URL)("Custom Order progress aggregation database behavior", () => {
  afterAll(async () => {
    if (customOrderIds.length > 0) await db().customOrder.deleteMany({ where: { id: { in: customOrderIds } } });
    if (spendingPersonId) {
      await db().ledgerEntry.deleteMany({ where: { personId: spendingPersonId } });
      await db().notification.deleteMany({ where: { personId: spendingPersonId } });
      await db().person.deleteMany({ where: { id: spendingPersonId } });
    }
    if (personId) {
      await db().requisitionUse.deleteMany({ where: { personId } });
      await db().project.deleteMany({ where: { ownerId: personId } });
      await db().person.deleteMany({ where: { id: personId } });
    }
  });

  test("preserves counts and ticket availability while reducing 400 history rows to 5 aggregate rows", async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Custom progress test" } });
    personId = person.id;
    await db().project.createMany({
      data: Array.from({ length: PROJECT_COUNT }, (_, index) => ({
        ownerId: personId,
        title: `Approved fixture ${index}`,
        track: TRACKS[index % TRACKS.length],
        status: "approved",
        approvedMinutes: 1380,
      })),
    });
    await db().requisitionUse.createMany({
      data: Array.from({ length: PROJECT_COUNT }, (_, index) => ({ personId, track: TRACKS[index % TRACKS.length] })),
    });

    const projectRows = await db().project.findMany({
      where: { ownerId: personId, status: "approved" },
      select: { track: true, approvedMinutes: true },
    });
    const useRows = await db().requisitionUse.findMany({
      where: { personId, OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] },
      select: { track: true },
    });
    const [projectTotals] = await db().$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS "count",
        COALESCE(SUM(GREATEST("approvedMinutes", 0)) FILTER (WHERE "track" = 'Tools'), 0) AS "toolsMinutes",
        COALESCE(SUM(GREATEST("approvedMinutes", 0)) FILTER (WHERE "track" = 'Systems'), 0) AS "systemsMinutes",
        COALESCE(SUM(GREATEST("approvedMinutes", 0)) FILTER (WHERE "track" = 'Compute'), 0) AS "computeMinutes",
        COALESCE(SUM(GREATEST("approvedMinutes", 0)) FILTER (WHERE "track" = 'Hardware'), 0) AS "hardwareMinutes"
      FROM "Project"
      WHERE "ownerId" = ${personId} AND "status" = 'approved'
    `;
    const useGroups = await db().requisitionUse.groupBy({
      by: ["track"],
      where: { personId, OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] },
      _count: { _all: true },
    });
    const eligibility = await customOrderEligibilityForPerson(personId);
    const available = await customOrderRequisitionsForPerson(personId);

    expect(projectRows).toHaveLength(PROJECT_COUNT);
    expect(useRows).toHaveLength(PROJECT_COUNT);
    expect(Number(projectTotals.count)).toBe(PROJECT_COUNT);
    expect(useGroups).toHaveLength(4);
    expect(projectRows.length + useRows.length).toBe(400);
    expect(1 + useGroups.length).toBe(5);
    expect(eligibility.approvedProjectCount).toBe(PROJECT_COUNT);
    expect(available).toEqual({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });
  });

  test("concurrent acceptances cannot spend the same confirmed Ore twice", async () => {
    const person = await db().person.create({ data: { email: `${RUN}-spend@example.test`, displayName: "Custom spend test" } });
    spendingPersonId = person.id;
    await db().ledgerEntry.create({
      data: {
        personId: spendingPersonId,
        amountOre: 500,
        status: "confirmed",
        kind: "dev_seed",
        reason: `Audit opening balance ${RUN}`,
        confirmedAt: new Date(),
      },
    });
    const first = await createQuotedOrder(spendingPersonId);
    const second = await createQuotedOrder(spendingPersonId);

    const results = await Promise.all([
      acceptCustomOrder({ ...first, personId: spendingPersonId, useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" }),
      acceptCustomOrder({ ...second, personId: spendingPersonId, useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" }),
    ]);
    const balance = await db().ledgerEntry.aggregate({ where: { personId: spendingPersonId, status: "confirmed" }, _sum: { amountOre: true } });

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.code === "insufficient_ore")).toHaveLength(1);
    expect(balance._sum.amountOre).toBe(100);
    expect(await db().customOrderAcceptance.count({ where: { personId: spendingPersonId } })).toBe(1);
  });

  test("the fulfiller alert carries a reference the desk can find", async () => {
    const buyer = await db().person.create({ data: { email: `${RUN}-alert-buyer@example.test`, displayName: "Alert buyer" } });
    const slackId = `U${Date.now().toString(36).toUpperCase()}`;
    const fulfiller = await db().person.create({ data: { email: `${RUN}-alert-fulfiller@example.test`, displayName: "Alert fulfiller", slackId } });
    try {
      await db().project.create({ data: { ownerId: buyer.id, title: "Alert fixture", track: "Tools", status: "approved", approvedMinutes: 999 * 60, flagshipAt: new Date() } });
      await db().fulfiller.create({ data: { personId: fulfiller.id, addedById: buyer.id, alertsOn: true } });
      const request = { itemName: "Alert item", supplierUrl: "https://example.test/item", specifications: "One of them", technicalUse: "Testing the alert", country: "Germany" };
      const made = await submitCustomOrder(buyer.id, request, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on", LOADOUT_ORDER_ALERTS: "on" });
      if (!made.ok) throw new Error(made.message);
      customOrderIds.push(made.id);
      // Nothing to buy yet: the alert waits for the buyer to accept a quote.
      expect(await db().botOutbox.count({ where: { dedupeKey: orderAlertDedupe(made.id, fulfiller.id) } })).toBe(0);

      const quote = await db().customOrderQuote.create({
        data: { orderId: made.id, version: 1, exactItem: "Alert item", baseOre: 100, tracks: [], discountPercent: 0, priceWithoutRequisitionOre: 100, requisitionEligible: false, priceWithRequisitionOre: 100, discountNote: "No discount applies.", requisitionNote: "No Requisition applies.", deliveryTerms: "Test only; nothing is sent.", createdById: fulfiller.id },
        select: { id: true },
      });
      await db().customOrder.update({ where: { id: made.id }, data: { status: "quoted", currentQuoteId: quote.id } });
      await db().ledgerEntry.create({ data: { personId: buyer.id, amountOre: 100, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
      expect(await acceptCustomOrder({ orderId: made.id, personId: buyer.id, quoteId: quote.id, useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on", LOADOUT_ORDER_ALERTS: "on" })).toMatchObject({ ok: true });

      const alert = await db().botOutbox.findUniqueOrThrow({ where: { dedupeKey: orderAlertDedupe(made.id, fulfiller.id) } });
      const ref = /CO-\w+/.exec(alert.text)?.[0] ?? "";
      const { rows } = await listDeskRows(parseDeskFilters({ q: ref }, true), { personId: fulfiller.id, isOwner: true });
      expect(ref).not.toBe("");
      expect(rows.map((row) => row.ref)).toEqual([`co-${made.id}`]);
    } finally {
      await db().botOutbox.deleteMany({ where: { slackId } });
      await db().customOrder.deleteMany({ where: { personId: buyer.id } });
      await db().notification.deleteMany({ where: { personId: buyer.id } });
      await db().ledgerEntry.deleteMany({ where: { personId: buyer.id } });
      await db().auditEvent.deleteMany({ where: { actorId: buyer.id } });
      await db().fulfiller.deleteMany({ where: { personId: fulfiller.id } });
      await db().project.deleteMany({ where: { ownerId: buyer.id } });
      await db().person.deleteMany({ where: { id: { in: [buyer.id, fulfiller.id] } } });
    }
  });
});
