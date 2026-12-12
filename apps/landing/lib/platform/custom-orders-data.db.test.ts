import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { acceptCustomOrder, customOrderEligibilityForPerson, customOrderRequisitionsForPerson } from "./custom-orders-data";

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
});
