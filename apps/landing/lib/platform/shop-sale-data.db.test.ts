// The shop-wide sale against the database: an owner starts, changes and ends it, each step audited, and the shop's own reads (the
// builder's shop progress, which checkout reads in its transaction, and the Budget) see it while it runs. Run with DATABASE_URL
// exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `shopsale-${Date.now().toString(36)}`;

const { db } = await import("./db");
const sales = await import("./shop-sale-data");
const { getEarnedShopProgress } = await import("./earned-shop-progress");
const { liveBudgetData } = await import("./budget-data");

describe.skipIf(!HAS_DB)("the shop-wide sale against the database", () => {
  afterAll(async () => {
    await db().shopSale.deleteMany({});
    await db().auditEvent.deleteMany({ where: { targetType: "shop_sale", actorId: RUN } });
  });

  test("an owner starts, changes and ends a sale, and each step is audited", async () => {
    await db().shopSale.deleteMany({});
    expect(await sales.activeSalePercent()).toBe(0);

    await sales.setShopSale({ percent: 15, endsAt: null }, RUN);
    expect(await sales.readShopSale()).toEqual({ percent: 15, endsAt: null });
    expect(await sales.activeSalePercent()).toBe(15);

    const ends = new Date(Date.now() + 86_400_000);
    await sales.setShopSale({ percent: 20, endsAt: ends }, RUN);
    expect(await sales.activeSalePercent()).toBe(20);
    expect(await sales.activeSalePercent(db(), new Date(ends.getTime() + 1))).toBe(0);

    await sales.endShopSale(RUN);
    await sales.endShopSale(RUN);
    expect(await sales.readShopSale()).toBeNull();

    const rows = await db().auditEvent.findMany({ where: { targetType: "shop_sale", actorId: RUN }, orderBy: { createdAt: "asc" }, select: { action: true, after: true } });
    expect(rows.map((row) => row.action)).toEqual(["shop.sale.set", "shop.sale.set", "shop.sale.ended"]);
    expect(rows[1].after).toEqual({ percent: 20, endsAt: ends.toISOString() });
  });

  test("the builder's shop progress and the Budget read the running sale", async () => {
    await sales.setShopSale({ percent: 12, endsAt: null }, RUN);
    expect((await getEarnedShopProgress(`${RUN}-nobody`)).sale).toBe(12);
    const budget = await liveBudgetData(db(), new Date(), [`${RUN}-nobody`]);
    expect(budget.salePercent).toBe(12);
    await sales.endShopSale(RUN);
    expect((await getEarnedShopProgress(`${RUN}-nobody`)).sale).toBe(0);
  });
});
