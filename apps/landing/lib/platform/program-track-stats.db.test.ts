// The Tracks & shop queries against a real database. Rows are dated in 2041 so no other test's rows fall in the window.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `trackstats-${Date.now().toString(36)}`;
const NOW = new Date("2041-06-15T12:00:00.000Z");
const WHEN = new Date("2041-06-14T10:00:00.000Z");

const { db } = await import("./db");
const { loadTrackStats } = await import("./program-track-stats");

describe.skipIf(!HAS_DB)("track and shop stats against the database", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db().shopOrder.deleteMany({ where: { personId: { in: ids } } });
    await db().shopItem.deleteMany({ where: { id: { startsWith: RUN } } });
    await db().project.deleteMany({ where: { ownerId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("counts tracks and orders without naming anyone, and leaves cancelled orders out", async () => {
    await db().shopItem.create({ data: { id: `${RUN}-item`, name: "Test board", kind: "Tools", baseOre: 10, tracks: [] } });
    for (let i = 0; i < 3; i++) {
      const person = await db().person.create({ data: { email: `${RUN}-${i}@example.test`, displayName: `${RUN}-name-${i}` }, select: { id: true } });
      ids.push(person.id);
      await db().project.create({ data: { ownerId: person.id, title: "T", track: "Compute", status: "approved", approvedMinutes: 60, createdAt: WHEN, submittedAt: WHEN } });
      await db().shopOrder.create({
        data: { number: `${RUN}-${i}`, personId: person.id, totalOre: 10, createdAt: WHEN, supplier: "Acme ", region: "Europe", status: "shipped", lines: { create: { itemId: `${RUN}-item`, quantity: 2, unitOre: 5 } } },
      });
    }
    await db().shopOrder.create({ data: { number: `${RUN}-x`, personId: ids[0]!, totalOre: 10, createdAt: WHEN, status: "cancelled", supplier: "Gone", lines: { create: { itemId: `${RUN}-item`, quantity: 9, unitOre: 5 } } } });

    const stats = await loadTrackStats(7, NOW);
    expect(stats.tracks.find((row) => row.track === "Compute")?.values).toMatchObject({ created: 3, ships: 3, approved: 3, approvalRate: 100, approvedHours: 3, builders: 3 });
    expect(stats.trend.series.find((s) => s.track === "Compute")).toMatchObject({ values: [0, 0, 0, 0, 0, 3, 0], previous: null });
    expect(stats.orders).toBe(3);
    expect(stats.items.rows).toEqual([{ name: "Test board", orders: 3, units: 6 }]);
    expect(stats.suppliers.rows).toEqual([{ name: "Acme", orders: 3, units: 6 }]);
    expect(stats.regions.rows).toEqual([{ name: "Europe", orders: 3, units: 6 }]);
    expect(stats.byTrack.find((row) => row.track === "Compute")?.items).toEqual([{ name: "Test board", orders: 3, units: 6 }]);
    const text = JSON.stringify(stats);
    for (const secret of [RUN, ...ids]) expect(text).not.toContain(secret);
  });
});
