// The wishlist query against a real database. Only this run's items are checked: the figures are as they stand now.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `wishstats-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { loadWishlistStats } = await import("./program-wishlist-stats");

describe.skipIf(!HAS_DB)("wishlist demand against the database", () => {
  const ids: string[] = [];
  beforeAll(async () => {
    for (const [suffix, reservedForId] of [["wanted", null], ["few", null], ["personal", "someone"]] as const) {
      await db().shopItem.create({ data: { id: `${RUN}-${suffix}`, name: `${RUN}-${suffix}`, kind: "Bench test kind", baseOre: 100, tracks: [], reservedForId } });
    }
    for (let i = 0; i < 4; i++) {
      const person = await db().person.create({ data: { email: `${RUN}-${i}@example.test`, displayName: `${RUN}-name-${i}` }, select: { id: true } });
      ids.push(person.id);
      const saves = [`${RUN}-wanted`, `${RUN}-personal`, ...(i < 2 ? [`${RUN}-few`] : [])];
      await db().shopSave.createMany({ data: saves.map((itemId) => ({ personId: person.id, itemId })) });
      // Three can pay the 100, one is close. Pending Ore cannot be spent, so it does not count.
      await db().ledgerEntry.create({ data: { personId: person.id, amountOre: i < 3 ? 100 : 80, kind: "adjustment", reason: "test" } });
      await db().ledgerEntry.create({ data: { personId: person.id, amountOre: 100, status: "pending", kind: "adjustment", reason: "test" } });
    }
  });
  afterAll(async () => {
    await db().ledgerEntry.deleteMany({ where: { personId: { in: ids } } });
    await db().shopItem.deleteMany({ where: { id: { startsWith: RUN } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("shows catalogue items with enough savers, and no one's name", async () => {
    const stats = await loadWishlistStats();
    const mine = stats.rows.filter((row) => row.name.startsWith(RUN));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: `${RUN}-wanted`, saved: 4, orders: 0, close: null });
    // A running shop sale can only bring more of them within reach.
    expect(mine[0]!.now).toBeGreaterThanOrEqual(3);
    expect(stats.hidden).toBe(true);
    for (const id of ids) expect(JSON.stringify(stats)).not.toContain(id);
  });
});
