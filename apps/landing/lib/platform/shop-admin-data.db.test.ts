// The staff side of the real shop against the database: hide and show, units left and the price, each audited, and a price set by
// hand kept by the seed. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `shopadmin-${Date.now().toString(36)}`;
const ID = `${RUN}-item`;

const { db } = await import("./db");
const admin = await import("./shop-admin-data");
const { settledOrBlocked, transactionBackendPid } = await import("./lock-waits.test-helper");

describe.skipIf(!HAS_DB)("the staff shop against the database", () => {
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetType: "shop_item", targetId: ID } });
    await db().shopItem.deleteMany({ where: { id: ID } });
  });

  test("an owner hides an item, sets its units left and its price, and each change is audited", async () => {
    await db().shopItem.create({ data: { id: ID, name: `Item ${RUN}`, kind: "Tools", baseOre: 100, tracks: [], stock: { create: { option: "", stock: 25 } } } });

    expect(await admin.setShopItemShown(ID, false, "owner-1")).toEqual({ ok: true });
    expect(await admin.setShopItemStock(ID, "", 3, "owner-1", 25)).toEqual({ ok: true });
    expect(await admin.setShopItemPricing(ID, { baseOre: 140, source: "https://example.com/item", altSource: "" }, "owner-1")).toEqual({ ok: true });

    const item = (await admin.listStaffCatalogue()).find((row) => row.id === ID);
    expect(item).toMatchObject({ shown: false, baseOre: 140, priceSourceUrl: "https://example.com/item", stock: [{ option: "", units: 3 }] });
    expect(item?.priceSetAt).toBeInstanceOf(Date);

    const actions = (await db().auditEvent.findMany({ where: { targetType: "shop_item", targetId: ID }, select: { action: true } })).map((row) => row.action).sort();
    expect(actions).toEqual(["shop.item.hidden", "shop.item.pricing", "shop.item.stock"]);
  });

  test("saving the links alone leaves the price to the catalogue file", async () => {
    await db().shopItem.update({ where: { id: ID }, data: { priceSetAt: null } });
    expect(await admin.setShopItemPricing(ID, { baseOre: 140, source: "", altSource: "https://example.com/other" }, "owner-1")).toEqual({ ok: true });
    expect((await db().shopItem.findUnique({ where: { id: ID } }))?.priceSetAt).toBeNull();
  });

  test("item details cannot price a personal item at 0", async () => {
    const buyer = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN }, select: { id: true } });
    try {
      await db().shopItem.update({ where: { id: ID }, data: { reservedForId: buyer.id } });
      expect(await admin.setShopItemPricing(ID, { baseOre: 0, source: "", altSource: "" }, "owner-1")).toEqual({ ok: false, message: "A personal item needs a price above 0." });
      expect((await db().shopItem.findUniqueOrThrow({ where: { id: ID } })).baseOre).toBe(140);
    } finally {
      await db().shopItem.update({ where: { id: ID }, data: { reservedForId: null, baseOre: 140 } });
      await db().person.delete({ where: { id: buyer.id } });
    }
  });

  test("a stock form opened before an order took a unit does not put the unit back", async () => {
    const where = { itemId_option: { itemId: ID, option: "" } };
    await db().shopOptionStock.update({ where, data: { stock: 10 } });
    let pending: Promise<unknown> = Promise.resolve();
    // The order's decrement is held open while the owner saves the form that still shows 10.
    await db().$transaction(async (tx) => {
      await tx.shopOptionStock.update({ where, data: { stock: { decrement: 1 } } });
      pending = admin.setShopItemStock(ID, "", 12, "owner-1", 10);
      await settledOrBlocked(pending, 1, await transactionBackendPid(tx));
    }, { timeout: 15_000 });

    expect(await pending).toEqual({ ok: false, message: "The units left changed while this page was open: there are 9 now. Check the number and save again." });
    expect((await db().shopOptionStock.findUniqueOrThrow({ where })).stock).toBe(9);
  });

  test("bad values and unknown items are refused", async () => {
    expect((await admin.setShopItemStock(ID, "", -1, "owner-1", 3)).ok).toBe(false);
    expect((await admin.setShopItemStock(ID, "Large", 2, "owner-1", 3)).ok).toBe(false);
    expect((await admin.setShopItemPricing(ID, { baseOre: 10, source: "javascript:alert(1)", altSource: "" }, "owner-1")).ok).toBe(false);
    expect((await admin.setShopItemPricing(ID, { baseOre: Number.NaN, source: "", altSource: "" }, "owner-1")).ok).toBe(false);
    expect((await admin.setShopItemShown("missing", true, "owner-1")).ok).toBe(false);
    expect(admin.checkStock("12")).toBe(12);
    expect(admin.checkStock("1.5")).toBeNull();
  });

  test("a stock count typed over units sold meanwhile is refused", async () => {
    await db().shopOptionStock.updateMany({ where: { itemId: ID, option: "" }, data: { stock: 10 } });
    // Two units are ordered after the owner's page showed 10.
    await db().shopOptionStock.updateMany({ where: { itemId: ID, option: "" }, data: { stock: 8 } });
    const refused = await admin.setShopItemStock(ID, "", 10, "owner-1", 10);
    expect(refused).toMatchObject({ ok: false, message: expect.stringContaining("there are 8 now") });
    expect((await db().shopOptionStock.findFirstOrThrow({ where: { itemId: ID, option: "" } })).stock).toBe(8);
    expect(await admin.setShopItemStock(ID, "", 12, "owner-1", 8)).toEqual({ ok: true });
    expect((await db().shopOptionStock.findFirstOrThrow({ where: { itemId: ID, option: "" } })).stock).toBe(12);
  });

  test("a price form from before a newer price is refused", async () => {
    await db().shopItem.update({ where: { id: ID }, data: { baseOre: 140, priceSourceUrl: "", altSourceUrl: "" } });
    const loaded = { baseOre: 140, priceSourceUrl: "", altSourceUrl: "" };
    expect(await admin.setShopItemPricing(ID, { baseOre: 200, source: "", altSource: "" }, "owner-1", new Date(), true, loaded)).toEqual({ ok: true });
    const stale = await admin.setShopItemPricing(ID, { baseOre: 140, source: "https://example.com/stale", altSource: "" }, "owner-2", new Date(), true, loaded);
    expect(stale).toMatchObject({ ok: false, message: expect.stringContaining("now 200 Ore") });
    expect(await db().shopItem.findUniqueOrThrow({ where: { id: ID } })).toMatchObject({ baseOre: 200, priceSourceUrl: "" });
  });

  test("editing an item's words leaves its newer price alone", async () => {
    await db().shopItem.update({ where: { id: ID }, data: { baseOre: 260 } });
    const edit = { name: `Item ${RUN}`, kind: "Tools", blurb: "Newer words.", tracks: [], delivery: "parcel", limited: false };
    expect(await admin.editShopItem(ID, edit, "owner-1", true)).toEqual({ ok: true });
    expect(await db().shopItem.findUniqueOrThrow({ where: { id: ID } })).toMatchObject({ baseOre: 260, blurb: "Newer words." });
  });

  test("adding a name that is already in the shop is refused, in any case", async () => {
    const again = { name: `ITEM ${RUN}`, kind: "Tools", blurb: "", tracks: [], delivery: "parcel", limited: false, baseOre: 10 };
    const refused = await admin.createShopItem(again, "owner-1", { silent: true });
    expect(refused).toMatchObject({ ok: false, message: expect.stringContaining("already in the shop") });
    expect(await db().shopItem.count({ where: { name: { in: [`Item ${RUN}`, `ITEM ${RUN}`] } } })).toBe(1);
  });
});
