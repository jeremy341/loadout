// The shop catalog from the database. Server only (uses the database). Read only apart from the seed.
//   listShopItems()             -> ShopItemView[]   active items with their stock (units left, all options)
//   shopItemFromDb(id)          -> ShopItemView | null   null for an unknown or inactive item
//   seedShopFromStatic()        -> { items, stockRows }  upserts the static catalog and adds missing stock rows; after the commit, queues the
//                                                        shop change post when an item was added, retired or changed (bot/shop-posts.ts)
//
// While no ShopItem rows exist at all, the reads fall back to the static catalog (stock null) so the shop still renders. Ordering
// needs rows: placeOrder refuses an item with no stock row, so nothing can be bought until the seed has run.
// The Reviewer Food Grant (food-grant.ts) is seeded too but left out of these public reads.
// The seed never resets stock or `active` on a re-run; it only fills in rows that are missing. Deleted and personal items are not
// part of these reads (a buyer's own pages use shop-catalogue.ts).
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { announceShopChanges } from "./bot/shop-posts-data";
import { shopChanges, type ShopSnapshot } from "./bot/shop-posts";
import { db } from "./db";
import { REVIEWER_GRANT } from "./food-grant";
import { RETIRED_SHOP_IDS, shopItemById, SHOP_ITEMS, type ShopItem } from "./shop";
import { ITEM_STOCK_MAX } from "./shop-item-rules";
import { shopItemFromRow, stockForNewItem } from "./shop-rules";

export type ShopItemView = ShopItem & { stock: number | null };

export async function listShopItems(): Promise<ShopItemView[]> {
  if ((await db().shopItem.count()) === 0) return SHOP_ITEMS.map((item) => ({ ...item, stock: null }));
  const rows = await db().shopItem.findMany({
    where: { id: { not: REVIEWER_GRANT.id }, active: true, deletedAt: null, reservedForId: null },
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
  if (id === REVIEWER_GRANT.id) return null;
  const row = await db().shopItem.findUnique({ where: { id }, include: { stock: true } });
  return row && row.active && !row.deletedAt && !row.reservedForId ? toView(row) : null;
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
      const rows = await tx.shopItem.findMany({ select: { id: true, name: true, kind: true, tracks: true, baseOre: true, blurb: true, limited: true, active: true, priceSetAt: true, editedAt: true, deletedAt: true } });
      before = rows.map((row) => ({ id: row.id, name: row.name, baseOre: row.baseOre, blurb: row.blurb, limited: row.limited, active: row.active }));
      // A price an owner set on Item details stays: the catalogue file's price only fills a row nobody has priced by hand.
      const staffPrice = new Map(rows.filter((row) => row.priceSetAt).map((row) => [row.id, row.baseOre]));
      // So do the words of an item an owner edited, and a deleted item stays deleted and is never posted.
      const edited = new Map(rows.filter((row) => row.editedAt).map((row) => [row.id, row]));
      const deleted = new Set(rows.filter((row) => row.deletedAt).map((row) => row.id));
      const merged = [...SHOP_ITEMS, REVIEWER_GRANT].map((item) => {
        const row = edited.get(item.id);
        const words = row ? { name: row.name, kind: row.kind, blurb: row.blurb, tracks: row.tracks as ShopItem["tracks"], limited: row.limited } : {};
        return { ...item, ...words, ...(staffPrice.has(item.id) ? { baseOre: staffPrice.get(item.id)! } : {}) };
      });
      catalog = merged.filter((item) => !deleted.has(item.id) && !item.reviewerGrant);
      for (const item of merged) {
        const limited = Boolean(item.limited);
        const fields = { name: item.name, kind: item.kind, baseOre: item.baseOre, tracks: [...item.tracks], blurb: item.blurb, limited };
        await tx.shopItem.upsert({ where: { id: item.id }, create: { id: item.id, active: true, delivery: item.delivery ?? "parcel", ...fields }, update: fields });

        const existing = await tx.shopOptionStock.findUnique({ where: { itemId_option: { itemId: item.id, option: "" } } });
        if (!existing) {
          // A grant is sent as a code, so it does not run out; the earned milestones are what limit it.
          const stock = item.reviewerGrant ? ITEM_STOCK_MAX : stockForNewItem(limited);
          await tx.shopOptionStock.create({ data: { itemId: item.id, option: "", stock } });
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
