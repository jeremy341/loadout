// The Budget page's live read against the real database: balances, each builder's own discount ceiling, open orders at their price
// before discounts, and credited hours per track. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `budget-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { liveBudgetData } = await import("./budget-data");
const { creditedProjects, creditedTrackMinutesForAll } = await import("./credited-progress-data");
const { reserves, costAtDiscount, oreCents } = await import("../reviewer/budget");
const { LEVEL_HOURS } = await import("./progress");

const people: string[] = [];
const items: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function credit(personId: string, amountOre: number, status = "confirmed"): Promise<void> {
  await db().ledgerEntry.create({ data: { personId, amountOre, status, kind: "dev_seed", reason: "Budget test", confirmedAt: status === "confirmed" ? new Date() : null } });
}

async function order(personId: string, status: string, paid: number, base: number | null): Promise<void> {
  const itemId = `${RUN}-item-${items.length}`;
  items.push(itemId);
  await db().shopItem.create({ data: { id: itemId, name: "Budget test item", kind: "Bench and lab", baseOre: 100, tracks: ["Tools"], active: true } });
  await db().shopOrder.create({
    data: { number: `${RUN}-${items.length}`.toUpperCase(), personId, status, totalOre: paid, lines: { create: [{ itemId, quantity: 1, unitOre: paid, baseUnitOre: base }] } },
  });
}

describe.skipIf(!HAS_DB)("Budget, read live from the database", () => {
  afterAll(async () => {
    if (!HAS_DB) return;
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("reviewer pay owed and paid out is read from the review payouts, cancelled ones left out", async () => {
    const reviewer = await person("reviewer");
    await db().reviewPayout.createMany({
      data: [
        { reviewerId: reviewer, kind: "approve", amountOre: 2, status: "pending" },
        { reviewerId: reviewer, kind: "needs-changes", amountOre: 1, status: "pending" },
        { reviewerId: reviewer, kind: "approve", amountOre: 2, status: "paid", paidAt: new Date() },
        { reviewerId: reviewer, kind: "ban", amountOre: 2, status: "cancelled" },
      ],
    });
    const data = await liveBudgetData(db(), new Date(), [reviewer]);
    expect(data.reviewerPay).toEqual({ pendingOre: 3, paidOre: 2 });
    expect(data.reviewers).toEqual([{ id: reviewer, name: `reviewer ${RUN}`, paidOre: 2, pendingOre: 3, paidCount: 1, pendingCount: 2 }]);
    expect(reserves(data).lines.find((line) => line.id === "reviewer-pay")?.ore).toBe(3);
  });

  test("the all-people credited read agrees with each person's own read", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await db().project.create({ data: { ownerId: owner, title: `${RUN} team`, track: "Tools", status: "approved", approvedMinutes: 30 * 60 }, select: { id: true } });
    await db().project.create({ data: { ownerId: owner, title: `${RUN} solo`, track: "Hardware", status: "approved", approvedMinutes: 90 } });
    await db().project.create({ data: { ownerId: owner, title: `${RUN} banned`, track: "Compute", status: "banned", approvedMinutes: 600, bannedAt: new Date() } });
    await db().journalEntry.create({ data: { projectId: ship.id, authorId: mate, title: "Work", body: "Approved work.", hours: 10, status: "approved", reviewAction: "approve-all", keptMinutes: 600 } });

    const all = (await creditedTrackMinutesForAll(db())).filter((row) => row.personId === owner || row.personId === mate);
    for (const id of [owner, mate]) {
      const own = await creditedProjects(db(), id);
      const byTrack = (rows: { track: string | null; minutes: number }[]) => Object.fromEntries(rows.filter((row) => row.minutes > 0).map((row) => [row.track, row.minutes]));
      const fromOwn = new Map<string | null, number>();
      for (const row of own) fromOwn.set(row.track, (fromOwn.get(row.track) ?? 0) + row.approvedMinutes);
      expect(byTrack(all.filter((row) => row.personId === id))).toEqual(byTrack([...fromOwn].map(([track, minutes]) => ({ track, minutes }))));
    }
    expect(all.find((row) => row.personId === owner && row.track === "Tools")?.minutes).toBe(20 * 60);
    expect(all.find((row) => row.personId === mate && row.track === "Tools")?.minutes).toBe(10 * 60);
    expect(all.some((row) => row.track === "Compute")).toBe(false);
  });

  test("balances count confirmed and pending Ore and cost at most each builder's own best discount", async () => {
    const levelled = await person("levelled");
    const fresh = await person("fresh");
    await db().project.create({ data: { ownerId: levelled, title: `${RUN} levelled`, track: "Tools", status: "approved", approvedMinutes: LEVEL_HOURS[14] * 60 } });
    await credit(levelled, 1_000);
    await credit(levelled, 200, "pending");
    await credit(fresh, 500);
    await credit(fresh, -900);

    const data = await liveBudgetData(db(), new Date(), [levelled, fresh]);
    expect(data.live).toBe(true);
    const held = data.builders.filter((builder) => builder.balanceOre > 0);
    expect(held).toHaveLength(1);
    expect(held[0].balanceOre).toBe(1_200);
    expect(held[0].bestDiscountPercent).toBeGreaterThan(10);
    const [balances] = reserves(data).lines;
    expect(balances.cents).toBe(oreCents(1_200));
    expect(balances.maxCents).toBe(costAtDiscount(oreCents(1_200), held[0].bestDiscountPercent));
    expect(data.tracks.find((row) => row.track === "Tools")).toEqual({ track: "Tools", hours: LEVEL_HOURS[14], builders: 1 });
    expect(data.approvedHours).toBe(LEVEL_HOURS[14]);
  });

  test("placed orders are open and priced before the discount; bought and cancelled ones are not reserved", async () => {
    const buyer = await person("buyer");
    await order(buyer, "placed", 80, 100);
    await order(buyer, "placed", 90, null);
    await order(buyer, "shipped", 70, 100);
    await order(buyer, "cancelled", 60, 100);

    const data = await liveBudgetData(db(), new Date(), [buyer]);
    expect(data.orders).toHaveLength(3);
    const [, open] = reserves(data).lines;
    expect(open.ore).toBe(170);
    expect(open.cents).toBe(oreCents(200));
    expect(reserves(data).discountRatio).toBeCloseTo(300 / 240, 6);
  });
});
