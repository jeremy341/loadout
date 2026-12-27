// The Builders, Shop and Requisition queries against a real database. Rows are dated in 2043 so no other test's rows fall in the window.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `peoplestats-${Date.now().toString(36)}`;
const NOW = new Date("2043-06-15T12:00:00.000Z");
const WHEN = new Date("2043-06-12T10:00:00.000Z");

const { db } = await import("./db");
const { loadBuilderStats, loadRequisitionStats, loadShopExtraStats } = await import("./program-people-stats");

describe.skipIf(!HAS_DB)("builder and shop stats against the database", () => {
  const ids: string[] = [];
  beforeAll(async () => {
    await db().shopItem.create({ data: { id: `${RUN}-item`, name: "Test scope", kind: "Bench test kind", baseOre: 500, tracks: ["Compute"], stock: { create: { stock: 1 } } } });
    await db().shopItem.create({ data: { id: `${RUN}-own`, name: `${RUN}-personal`, kind: "Bench test kind", baseOre: 500, tracks: ["Compute"], reservedForId: "someone", stock: { create: { stock: 0 } } } });
    for (let i = 0; i < 4; i++) {
      const person = await db().person.create({ data: { email: `${RUN}-${i}@example.test`, displayName: `${RUN}-name-${i}`, createdAt: WHEN }, select: { id: true } });
      ids.push(person.id);
      await db().project.create({ data: { ownerId: person.id, title: "T", track: "Compute", status: "approved", approvedMinutes: 25 * 60, createdAt: WHEN, submittedAt: WHEN, firstShippedAt: WHEN } });
      // The fourth builder's order is cancelled, which gives the Requisition back.
      await db().shopOrder.create({
        data: {
          number: `${RUN}-${i}`,
          personId: person.id,
          totalOre: 425,
          createdAt: WHEN,
          status: i === 3 ? "cancelled" : "shipped",
          lines: { create: { itemId: `${RUN}-item`, quantity: 1, unitOre: 425, baseUnitOre: 500 } },
          events: i === 3 ? undefined : { create: { status: "shipped", at: new Date(WHEN.getTime() + 3_600_000) } },
          requisitions: { create: { personId: person.id, track: "Compute", usedAt: WHEN, itemId: `${RUN}-item`, savedOre: 50 } },
        },
      });
    }
  });
  afterAll(async () => {
    await db().requisitionUse.deleteMany({ where: { personId: { in: ids } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: ids } } });
    await db().shopItem.deleteMany({ where: { id: { startsWith: RUN } } });
    await db().project.deleteMany({ where: { ownerId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  const anonymous = (stats: unknown) => {
    const text = JSON.stringify(stats);
    for (const secret of [RUN, ...ids]) expect(text).not.toContain(secret);
  };

  test("counts the funnel and activity without naming anyone", async () => {
    const stats = await loadBuilderStats(7, NOW);
    expect(stats.funnel.map((row) => row.count)).toEqual([4, 0, 4, 4, 4, 3]);
    expect(stats).toMatchObject({ signups: 4, active: 4, fresh: 4, returning: 0 });
    anonymous(stats);
  });

  test("counts orders and stage times, and never lists a personal item", async () => {
    const stats = await loadShopExtraStats(7, NOW);
    expect(stats.orders).toBe(3);
    expect(stats.categories.rows).toEqual([{ name: "Bench test kind", orders: 3, units: 3 }]);
    expect(stats.times.toShip).toBe(1);
    expect(stats.lowStock).toContainEqual({ name: "Test scope", stock: 1 });
    expect(JSON.stringify(stats)).not.toContain("personal");
    for (const id of ids) expect(JSON.stringify(stats)).not.toContain(id);
  });

  test("counts Requisitions, leaving out the one given back", async () => {
    const stats = await loadRequisitionStats(7, NOW);
    expect(stats).toMatchObject({ uses: 3, saved: 150, orderShare: 100 });
    expect(stats.items.rows).toEqual([{ name: "Test scope", uses: 3, saved: 150 }]);
    expect(stats.categories.rows).toEqual([{ name: "Bench test kind", uses: 3, saved: 150 }]);
    expect(stats.holdings.total!.used).toBeGreaterThanOrEqual(3);
    anonymous({ ...stats, holdings: stats.holdings });
  });
});
