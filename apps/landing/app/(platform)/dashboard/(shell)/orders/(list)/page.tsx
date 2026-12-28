import type { Metadata } from "next";
import { OrdersView } from "@/app/_components/platform/OrdersView";
import { ORDERS, parseOrdersTab, wishlistEntries } from "@/lib/platform/orders";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { requireViewer } from "@/lib/platform/session";
import { ordersForViewer, savedForViewer, shopOrderingOn } from "@/lib/platform/shop-ordering";
import { listSaved } from "@/lib/platform/wishlist-data";
import { removeSavedAction } from "../actions";

export const metadata: Metadata = { title: "Orders - LOADOUT" };

// The builder's orders and wishlist for the Shop. Pixl's dashboard has no builder orders page, so this is designed from
// plans/ROADMAP.md: a history with a status, and a personal wishlist that reserves nothing. Real rows are read for the signed-in
// person (what they paid is never re-priced). With no real rows, local development keeps showing the fixture rows so the
// screens are not empty; production shows the empty state. Removing a wishlist item needs the shop-ordering flag. The tab is
// in the address (?tab=wishlist).
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const tab = parseOrdersTab(await searchParams);
  const [{ approved, sale }, orders, saved, ownSaved, ordering, catalogue] = await Promise.all([
    getEarnedShopProgress(viewer.id),
    ordersForViewer(viewer.id),
    savedForViewer(viewer.id),
    listSaved(viewer.id),
    shopOrderingOn(),
    buyerCatalogue(viewer.id),
  ]);
  const sample = tab === "orders" ? orders.some((order) => ORDERS.some((fixture) => fixture === order)) : saved.length > 0 && ownSaved.length === 0;

  return (
    <OrdersView
      tab={tab}
      orders={orders}
      wishlist={wishlistEntries(saved, approved, sale, catalogue.find)}
      approved={approved}
      find={catalogue.find}
      sample={sample}
      removeSaved={ordering ? removeSavedAction : undefined}
    />
  );
}
