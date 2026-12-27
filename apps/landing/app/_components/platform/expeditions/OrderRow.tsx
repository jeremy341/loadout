import Link from "next/link";
import { ShopPhoto } from "@/app/_components/platform/ShopCard";
import { Status } from "@/components/ui/Status";
import { statusDay } from "@/lib/platform/orders";
import { viewCount, viewLines, viewSummary, viewTotal, type ViewOrder } from "@/lib/platform/orders-view";
import type { ShopItem, TrackHours } from "@/lib/platform/shop";
import { OrderRail } from "./OrderRail";

// One order in the history. One still on its way is a sheet with its rail; a finished one (`past`) is a ruled row without it.
// Both show the order number (the one link, which covers the row) beside the facts (when it was placed,
// the total in Ore, how many items), then the first item's picture as a sticker with what is in it and a Status, and the order
// rail. A real order shows what was paid; a cancelled one shows Cancelled and where its rail stopped. "Ship to" is not stored, so it is not shown.
export function OrderRow({ order, approved, find, past = false }: Readonly<{ order: ViewOrder; approved: TrackHours; find?: (id: string) => ShopItem | null; past?: boolean }>) {
  const first = viewLines(order, approved, find)[0];
  const cancelled = order.cancelled === true;
  const placed = statusDay(order, "placed");
  return (
    <li className={past ? "ex-row ex-order" : "ex-row ex-order pf-paper"} data-past={past || undefined}>
      <div className="ol-bar">
        <dl className="ol-bar-facts">
          <div>
            <dt>Placed</dt>
            <dd>{placed ?? "-"}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{viewTotal(order, approved).toLocaleString("en-GB")} Ore</dd>
          </div>
          <div>
            <dt>Items</dt>
            <dd>{viewCount(order, approved)}</dd>
          </div>
        </dl>
        <h3 className="ex-name">
          <Link className="ex-stretch" href={`/dashboard/orders/${order.id}`}>
            Order {order.number}
          </Link>
        </h3>
      </div>
      <div className="ol-body">
        <span className="ex-thumb">{first ? <ShopPhoto item={first.item} /> : null}</span>
        <div className="ex-main">
          <p className="ex-summary">{viewSummary(order, approved, find)}</p>
          <Status status={cancelled ? "cancelled" : order.status} />
        </div>
      </div>
      {past ? null : <OrderRail order={order} label={`Progress of order ${order.number}`} />}
    </li>
  );
}
