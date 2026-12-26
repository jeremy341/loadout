// The catalogue a signed-in buyer sees, read from the database so a page shows the price, stock and visibility that checkout uses
// (orders-data.ts placeOrder). Server only.
//   buyerCatalogue(personId) -> { items, find }
//     items      what is on the shelf for this person: shown, not deleted, and not another person's personal item. Their own personal
//                item is listed first, until they have an order for it.
//                The Reviewer Food Grant is on it only while they have an unused earned grant (food-grant.ts).
//     find(id)   any item they may read about, hidden and deleted ones included (marked offShelf), so an old order or a saved item
//                keeps its name. Another person's personal item is never found, and the grant only by someone who earned one.
// While no ShopItem rows exist the static catalogue stands in (stock unknown), as in shop-data.ts.
import { db } from "./db";
import { REVIEWER_GRANT } from "./food-grant";
import { foodGrantStatus } from "./food-grant-data";
import { shopItemById, SHOP_ITEMS, type ShopItem } from "./shop";
import { shopItemFromRow } from "./shop-rules";

export type BuyerCatalogue = { items: ShopItem[]; find: (id: string) => ShopItem | null };

export async function buyerCatalogue(personId: string): Promise<BuyerCatalogue> {
  const rows = await db().shopItem.findMany({
    include: { stock: { select: { option: true, stock: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (rows.length === 0) {
    const items = SHOP_ITEMS.map((item) => ({ ...item, stock: null }));
    return { items, find: (id) => items.find((item) => item.id === id) ?? null };
  }

  const mine = rows.filter((row) => row.reservedForId === personId).map((row) => row.id);
  const bought = new Set(
    mine.length === 0
      ? []
      : (await db().shopOrderLine.findMany({ where: { itemId: { in: mine }, order: { personId, status: { not: "cancelled" } } }, select: { itemId: true } })).map((line) => line.itemId),
  );

  const grants = rows.some((row) => row.id === REVIEWER_GRANT.id) ? await foodGrantStatus(personId) : null;

  const all = new Map<string, ShopItem>();
  for (const row of rows) {
    if (row.reservedForId && row.reservedForId !== personId) continue;
    const grant = row.id === REVIEWER_GRANT.id ? grants : null;
    // Someone who never earned a food grant cannot find it at all.
    if (grant && grant.earned === 0 && grant.claimed === 0) continue;
    const offShelf = !row.active || row.deletedAt !== null || bought.has(row.id) || grant?.available === 0;
    all.set(row.id, {
      ...shopItemFromRow(row, shopItemById(row.id)),
      // The buyer pages order without an option, so the stock that counts is the one checkout takes from.
      stock: row.stock.find((entry) => entry.option === "")?.stock ?? 0,
      ...(offShelf ? { offShelf: true } : {}),
      ...(grant ? { grantsLeft: grant.available } : {}),
      ...(row.reservedForId ? { personal: true } : {}),
    });
  }

  // Featured order: the personal items and an unused food grant, then the order of the static list, then items staff added since, oldest first.
  const place = new Map(SHOP_ITEMS.map((item, index) => [item.id, index]));
  const rank = (item: ShopItem) => (item.personal || item.reviewerGrant ? -1 : (place.get(item.id) ?? SHOP_ITEMS.length));
  const items = [...all.values()].filter((item) => !item.offShelf).sort((a, b) => rank(a) - rank(b));
  return { items, find: (id) => all.get(id) ?? null };
}
