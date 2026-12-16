// The switch for real ordering, and what the Orders pages read for the signed-in person. Server only (uses the database).
//   shopOrderingOn()          the FeatureFlag row "shop-ordering" (listed in KNOWN_FLAGS, so the owner's Flags page can switch it); no row, or a failed read, is off
//   ordersForViewer(id)       the person's real orders; none and NODE_ENV=development shows the fixture orders so local screens are not empty
//   orderForViewer(id, slug)  one order by its lower-case number, with the same development fallback
//   savedForViewer(id)        the person's saved catalog ids, with the same fallback for the wishlist
// Production never shows fixtures. Ordering stays closed until the owner switches the flag on.
import { isFlagOn, type FlagName } from "./flags";
import { ORDERS, orderById, WISHLIST_IDS } from "./orders";
import { listOrdersFor, orderForPerson } from "./orders-data";
import type { ViewOrder } from "./orders-view";
import { listSaved } from "./wishlist-data";

export const SHOP_ORDERING_FLAG = "shop-ordering" satisfies FlagName;

const showFixtures = () => process.env.NODE_ENV === "development";

export async function shopOrderingOn(): Promise<boolean> {
  try {
    return await isFlagOn(SHOP_ORDERING_FLAG);
  } catch (error) {
    // Closed on purpose when the database cannot answer, but say so: a quiet "ordering is closed" hides an outage.
    console.error("shop_ordering.flag_read_failed", (error as Error)?.name ?? "error");
    return false;
  }
}

export async function ordersForViewer(personId: string): Promise<ViewOrder[]> {
  const rows = await listOrdersFor(personId);
  if (rows.length > 0) return rows;
  return showFixtures() ? [...ORDERS] : [];
}

export async function orderForViewer(personId: string, slug: string): Promise<ViewOrder | null> {
  const row = await orderForPerson(personId, slug);
  if (row) return row;
  if (!showFixtures()) return null;
  // Fixtures only stand in while the person has no real orders at all.
  if ((await listOrdersFor(personId)).length > 0) return null;
  return orderById(slug.trim().toLowerCase());
}

export async function savedForViewer(personId: string): Promise<string[]> {
  const ids = await listSaved(personId);
  if (ids.length > 0) return ids;
  return showFixtures() ? [...WISHLIST_IDS] : [];
}
