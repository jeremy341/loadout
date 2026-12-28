import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { ORDERS_CLOSED_SENTENCE, ORDERS_TAB_LABELS, ORDERS_TABS, ordersHref, type OrdersTab, type WishlistEntry } from "@/lib/platform/orders";
import type { ViewOrder } from "@/lib/platform/orders-view";
import type { ShopItem, TrackHours } from "@/lib/platform/shop";
import { SectionLine } from "./SectionLine";
import { OrderRow } from "./expeditions/OrderRow";
import { WishlistRow } from "./expeditions/WishlistRow";
import { PageNote } from "./PageNote";
import "./expeditions.css";
import "./filter-rows.css";
import "./orders-live.css";
import "./records.css";

type Props = {
  tab: OrdersTab;
  orders: readonly ViewOrder[];
  wishlist: readonly WishlistEntry[];
  approved: TrackHours;
  find?: (id: string) => ShopItem | null;
  // Local development stands fixtures in for a person with nothing of their own. The page says so.
  sample?: boolean;
  // Given while ordering is on: takes an item off the wishlist.
  removeSaved?: (formData: FormData) => Promise<void>;
};

const shopLink = <Button variant="secondary" href="/dashboard/shop">Browse the Shop</Button>;

function OrdersTabBody({ orders, approved, find }: Readonly<Pick<Props, "orders" | "approved" | "find">>) {
  if (orders.length === 0) return <EmptyState className="pf-rec-empty" action={shopLink}>No orders yet.</EmptyState>;
  // What is still on its way leads; delivered and cancelled orders are history.
  const past = orders.filter((order) => order.cancelled === true || order.status === "delivered");
  const open = orders.filter((order) => !past.includes(order));
  return (
    <>
      {open.length > 0 ? (
        <section aria-labelledby="open-orders-heading">
          <SectionLine id="open-orders-heading" title="On the way" count={<>{open.length}<span className="pf-sr"> in all</span></>} />
          <ul className="ol-list ol-open">{open.map((order) => <OrderRow key={order.id} order={order} approved={approved} find={find} />)}</ul>
        </section>
      ) : null}
      {past.length > 0 ? (
        <section aria-labelledby="past-orders-heading">
          <SectionLine id="past-orders-heading" title="Past orders" count={<>{past.length}<span className="pf-sr"> in all</span></>} />
          <ul className="ol-list pf-rec-list pf-plate">{past.map((order) => <OrderRow key={order.id} order={order} approved={approved} find={find} past />)}</ul>
        </section>
      ) : null}
    </>
  );
}

function WishlistTabBody({ wishlist, removeSaved }: Readonly<Pick<Props, "wishlist" | "removeSaved">>) {
  return (
    <section className="ol-saved" aria-labelledby="wishlist-heading">
      <h2 id="wishlist-heading" className="pf-sr">Your wishlist</h2>
      <PageNote label="Provisional">Wishlist prices use the draft catalog. Prices, level gates, availability, stock, and fulfilment are not confirmed.</PageNote>
      <p className="ex-closed" id="wishlist-note">
        {removeSaved ? "Save items from their Shop page." : ORDERS_CLOSED_SENTENCE} A wishlist does not reserve stock or lock a price.
      </p>
      {wishlist.length === 0 ? (
        <EmptyState className="pf-rec-empty" action={shopLink}>Nothing saved yet.</EmptyState>
      ) : (
        <ul className="ol-list ol-wishlist pf-rec-list pf-plate">
          {wishlist.map((entry) => (
            <WishlistRow key={entry.item.id} entry={entry} noteId="wishlist-note" remove={removeSaved} />
          ))}
        </ul>
      )}
    </section>
  );
}

// The Orders page as plain props: the orders on their way, the past ones, and the wishlist on its own tab.
export function OrdersView({ tab, orders, wishlist, approved, find, sample = false, removeSaved }: Readonly<Props>) {
  const counts = { orders: orders.length, wishlist: wishlist.length };
  return (
    <>
      <PageHeader title="Orders" lead="What you have ordered from the Shop, and the items you are saving." />
      <div className="pf-rows">
        <Tabs
          className="pf-section-tabs"
          label="Orders and wishlist"
          value={tab}
          items={ORDERS_TABS.map((item) => ({ key: item, href: ordersHref(item), label: ORDERS_TAB_LABELS[item], count: counts[item] }))}
        />
        {sample ? <PageNote label="Sample preview">{tab === "orders" ? "These orders are examples, not yours." : "These saved items are examples, not yours."}</PageNote> : null}
        {tab === "orders" ? <OrdersTabBody orders={orders} approved={approved} find={find} /> : <WishlistTabBody wishlist={wishlist} removeSaved={removeSaved} />}
      </div>
    </>
  );
}
