import type { Metadata } from "next";
import { OrderRow } from "@/app/_components/platform/expeditions/OrderRow";
import { WishlistRow } from "@/app/_components/platform/expeditions/WishlistRow";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/orders-live.css";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import "@/app/_components/platform/filter-rows.css";
import { ORDERS_CLOSED_SENTENCE, ORDERS_TAB_LABELS, ORDERS_TABS, ordersHref, parseOrdersTab, wishlistEntries } from "@/lib/platform/orders";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { requireViewer } from "@/lib/platform/session";
import { ordersForViewer, savedForViewer, shopOrderingOn } from "@/lib/platform/shop-ordering";
import { removeSavedAction } from "./actions";

export const metadata: Metadata = { title: "Orders - LOADOUT" };

// The builder's orders and wishlist for the Shop. Pixl's dashboard has no builder orders page, so this is designed from
// plans/ROADMAP.md: a history with a status, and a personal wishlist that reserves nothing. Real rows are read for the signed-in
// person (what they paid is never re-priced). With no real rows, local development keeps showing the fixture rows so the
// screens are not empty; production shows the empty state. Removing a wishlist item needs the shop-ordering flag. The tab is
// in the address (?tab=wishlist).
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const tab = parseOrdersTab(await searchParams);
  const [progress, orders, saved, ordering, catalogue] = await Promise.all([
    getEarnedShopProgress(viewer.id),
    ordersForViewer(viewer.id),
    savedForViewer(viewer.id),
    shopOrderingOn(),
    buyerCatalogue(viewer.id),
  ]);
  const { approved } = progress;
  const wishlist = wishlistEntries(saved, approved, progress.sale, catalogue.find);
  const counts = { orders: orders.length, wishlist: wishlist.length };

  return (
    <>
      <PageHeader title="Orders" lead="What you have ordered from the Shop, and the items you are saving." />

      <div className="pf-rows">
      <Tabs
        className="pf-section-tabs"
        label="Orders and wishlist"
        value={tab}
        items={ORDERS_TABS.map((item) => ({
          key: item,
          href: ordersHref(item),
          label: ORDERS_TAB_LABELS[item],
          count: counts[item],
        }))}
      />

      {tab === "orders" ? (
        orders.length === 0 ? (
          <EmptyState action={<Button variant="secondary" href="/dashboard/shop">Browse the Shop</Button>}>No orders yet.</EmptyState>
        ) : (
          <section aria-labelledby="orders-heading">
            <h2 id="orders-heading" className="pf-sr">
              Your orders
            </h2>
            <ul className="ol-list">
              {orders.map((order) => (
                <OrderRow key={order.id} order={order} approved={approved} find={catalogue.find} />
              ))}
            </ul>
          </section>
        )
      ) : (
        <section aria-labelledby="wishlist-heading">
          <h2 id="wishlist-heading" className="pf-sr">
            Your wishlist
          </h2>
          <Callout tone="warning" title="Provisional">
            <p>Wishlist prices use the draft catalog. Prices, level gates, availability, stock, and fulfilment are not confirmed.</p>
          </Callout>
          <div className="ex-tools">
            {ordering ? (
              <p className="ex-closed" id="wishlist-note">
                Save items from their Shop page. A wishlist does not reserve stock or lock a price.
              </p>
            ) : (
              <>
                <Button disabled aria-describedby="wishlist-note">
                  Add an item
                </Button>
                <p className="ex-closed" id="wishlist-note">
                  {ORDERS_CLOSED_SENTENCE} A wishlist does not reserve stock or lock a price.
                </p>
              </>
            )}
          </div>
          {wishlist.length === 0 ? (
            <EmptyState action={<Button variant="secondary" href="/dashboard/shop">Browse the Shop</Button>}>Nothing saved yet.</EmptyState>
          ) : (
            <ul className="ol-list ol-wishlist">
              {wishlist.map((entry) => (
                <WishlistRow key={entry.item.id} entry={entry} noteId="wishlist-note" remove={ordering ? removeSavedAction : undefined} />
              ))}
            </ul>
          )}
        </section>
      )}
      </div>
    </>
  );
}
