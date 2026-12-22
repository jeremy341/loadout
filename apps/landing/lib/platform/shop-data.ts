// The shop catalog from the database. Server only (uses the database). Read only apart from the seed.
//   listShopItems()             -> ShopItemView[]   active items with their stock (units left, all options)
//   shopItemFromDb(id)          -> ShopItemView | null   null for an unknown or inactive item
//   seedShopFromStatic()        -> { items, stockRows }  upserts the static catalog and adds missing stock rows; after the commit, queues the
//                                                        shop change post when an item was added, retired or changed (bot/shop-posts.ts)
//
// While no ShopItem rows exist at all, the reads fall back to the static catalog (stock null) so the shop still renders. Ordering
// needs rows: placeOrder refuses an item with no stock row, so nothing can be bought until the seed has run.
// The seed never resets stock or `active` on a re-run; it only fills in rows that are missing.
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { announceShopChanges } from "./bot/shop-posts-data";
import { shopChanges, type ShopSnapshot } from "./bot/shop-posts";
import { db } from "./db";
import { RETIRED_SHOP_IDS, shopItemById, SHOP_ITEMS, type ShopItem } from "./shop";
import { shopItemFromRow, stockForNewItem } from "./shop-rules";

export type ShopItemView = ShopItem & { stock: number | null };

export async function listShopItems(): Promise<ShopItemView[]> {
  if ((await db().shopItem.count()) === 0) return SHOP_ITEMS.map((item) => ({ ...item, stock: null }));
  const rows = await db().shopItem.findMany({
    where: { active: true },
    include: { stock: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toView);
}

export async function shopItemFromDb(id: string): Promise<ShopItemView | null> {
  if ((await db().shopItem.count()) === 0) {
    const base = shopItemById(id);
    return base ? { ...base, stock: null } : null;
  }
  const row = await db().shopItem.findUnique({ where: { id }, include: { stock: true } });
  return row && row.active ? toView(row) : null;
}

type ItemWithStock = Prisma.ShopItemGetPayload<{ include: { stock: true } }>;

function toView(row: ItemWithStock): ShopItemView {
  const stock = row.stock.reduce((sum, entry) => sum + entry.stock, 0);
  return { ...shopItemFromRow(row, shopItemById(row.id)), stock };
}

// Writes the static catalog into the database. Run from scripts/seed-shop.ts. Catalog fields are overwritten to match the static
// list (but a price an owner set on Item details is kept); stock rows are created only when missing, and `active` is left alone so a
// staff switch-off survives a re-seed. The one exception: rows for retired items are switched off.
export async function seedShopFromStatic(client?: PrismaClient): Promise<{ items: number; stockRows: number }> {
  const c = client ?? db();
  let stockRows = 0;
  let before: ShopSnapshot[] = [];
  let catalog: readonly ShopItem[] = SHOP_ITEMS;
  await c.$transaction(
    async (tx) => {
      // Serialize the snapshot and writes so concurrent seeds cannot report the same change.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"loadout:shop-seed"}))`;
      const rows = await tx.shopItem.findMany({ select: { id: true, name: true, baseOre: true, blurb: true, limited: true, active: true, priceSetAt: true } });
      before = rows.map((row) => ({ id: row.id, name: row.name, baseOre: row.baseOre, blurb: row.blurb, limited: row.limited, active: row.active }));
      // A price an owner set on Item details stays: the catalogue file's price only fills a row nobody has priced by hand.
      const staffPrice = new Map(rows.filter((row) => row.priceSetAt).map((row) => [row.id, row.baseOre]));
      catalog = SHOP_ITEMS.map((item) => (staffPrice.has(item.id) ? { ...item, baseOre: staffPrice.get(item.id)! } : item));
      for (const item of catalog) {
        const limited = Boolean(item.limited);
        const fields = { name: item.name, kind: item.kind, baseOre: item.baseOre, tracks: [...item.tracks], blurb: item.blurb, limited };
        await tx.shopItem.upsert({ where: { id: item.id }, create: { id: item.id, active: true, ...fields }, update: fields });

        const existing = await tx.shopOptionStock.findUnique({ where: { itemId_option: { itemId: item.id, option: "" } } });
        if (!existing) {
          await tx.shopOptionStock.create({ data: { itemId: item.id, option: "", stock: stockForNewItem(limited) } });
          stockRows += 1;
        }
      }
      await tx.shopItem.updateMany({ where: { id: { in: [...RETIRED_SHOP_IDS] } }, data: { active: false } });
    },
    { timeout: 60_000, isolationLevel: "ReadCommitted" },
  );
  // After the commit. Nothing is posted for a first seed (no rows before) or a run that changed no catalog field.
  await announceShopChanges(shopChanges(before, catalog, RETIRED_SHOP_IDS), process.env, c);
  return { items: SHOP_ITEMS.length, stockRows };
}
