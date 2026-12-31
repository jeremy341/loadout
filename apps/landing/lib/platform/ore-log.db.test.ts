// The Ore log, a builder's history and the fulfiller leaderboard against a real database. Totals are program-wide, so they are
// compared with what was there before this test's rows.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `orelog-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { oreLog, oreLogHref, oreTotals, parseOreLog } = await import("./ore-log");
const { builderHistory } = await import("./builder-history");
const { fulfillerLeaderboard } = await import("./fulfiller-leaderboard");
const { fulfillerProfile } = await import("./fulfiller-profile");

test("unreadable filters are ignored", () => {
  const filters = parseOreLog({ kind: "nope", status: "nope", from: "2026-02-30", to: "soon", page: "-4" });
  expect(filters).toEqual({ q: "", personId: "", kind: null, status: null, from: "", to: "", page: 1 });
  expect(oreLogHref(filters)).toBe("/ore");
  expect(oreLogHref(parseOreLog({ q: "kes", status: "pending" }), 2)).toBe("/ore?q=kes&status=pending&page=2");
});

describe.skipIf(!HAS_DB)("ore log against the database", () => {
  const ids: string[] = [];
  const itemId = `${RUN}-item`;
  afterAll(async () => {
    await db().ledgerEntry.deleteMany({ where: { personId: { in: ids } } });
    await db().staffPay.deleteMany({ where: { personId: { in: ids } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: ids } } });
    await db().shopItem.deleteMany({ where: { id: itemId } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("filters rows, totals them, lists a builder's history and ranks fulfillers", async () => {
    const person = async (name: string) => {
      const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${RUN} ${name}`, handle: `${RUN}-${name}` }, select: { id: true } });
      ids.push(row.id);
      return row.id;
    };
    const builder = await person("builder");
    const sender = await person("sender");
    const before = await oreTotals();
    const entry = (personId: string, amountOre: number, kind: string, at: string, status = "confirmed") => ({ personId, amountOre, kind, status, reason: `${RUN} ${kind}`, createdAt: new Date(at) });
    await db().ledgerEntry.createMany({
      data: [
        entry(builder, 100, "approved_hours", "2026-03-01T00:00:00Z"),
        entry(builder, -40, "shop_purchase", "2026-03-02T23:59:00Z"),
        entry(builder, 30, "approved_hours", "2026-03-03T00:00:00Z", "pending"),
        entry(sender, 5, "fulfilment_payout", "2026-03-04T00:00:00Z"),
      ],
    });
    // The history a fulfiller is paid for is the staff pay record; the ledger above holds the whole Ore of it.
    await db().staffPay.create({ data: { personId: sender, source: "fulfilment", amountTenths: 55, reason: `${RUN} fulfilment` } });
    await db().shopItem.create({ data: { id: itemId, name: "Test widget", kind: "gear", baseOre: 40, tracks: [], active: false } });
    await db().shopOrder.create({
      data: { number: `${RUN}-1`, personId: builder, totalOre: 40, status: "shipped", shippedById: sender, lines: { create: { itemId, quantity: 2, unitOre: 20 } } },
    });

    const after = await oreTotals();
    expect({ given: after.given - before.given, spent: after.spent - before.spent, pending: after.pending - before.pending, outstanding: after.outstanding - before.outstanding }).toEqual({
      given: 105,
      spent: 40,
      pending: 30,
      outstanding: 65,
    });

    const all = await oreLog(parseOreLog({ q: `@${RUN}-BUILDER` }));
    expect(all.rows.map((row) => row.amountOre)).toEqual([30, -40, 100]);
    expect(Object.keys(all.rows[0]!).sort()).toEqual(["amountOre", "createdAt", "handle", "id", "kind", "name", "personId", "reason", "status"]);
    const windowed = await oreLog(parseOreLog({ person: builder, from: "2026-03-02", to: "2026-03-02" }));
    expect(windowed.rows.map((row) => row.amountOre)).toEqual([-40]);
    expect((await oreLog(parseOreLog({ person: builder, kind: "approved_hours", status: "confirmed" }))).total).toBe(1);

    const history = await builderHistory(builder);
    expect(history).toMatchObject({ oreCount: 3, orderCount: 1 });
    expect(history.ore[0]!.amountOre).toBe(30);
    expect(history.orders[0]).toMatchObject({ number: `${RUN}-1`, items: "Test widget × 2", totalOre: 40 });

    const rank = (await fulfillerLeaderboard()).find((row) => row.personId === sender);
    const profile = await fulfillerProfile(sender);
    expect(rank).toMatchObject({ completed: 1, paidOre: 5.5 });
    expect(rank).toMatchObject({ completed: profile!.shipped.length, paidOre: profile!.paidOre });
    expect((await fulfillerLeaderboard()).some((row) => row.personId === builder)).toBe(false);
  });
});
