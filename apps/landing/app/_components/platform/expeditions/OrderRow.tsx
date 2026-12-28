import Link from "next/link";
import { ShopPhoto } from "@/app/_components/platform/ShopCard";
import { Status } from "@/components/ui/Status";
import { statusDay } from "@/lib/platform/orders";
import { viewCount, viewLines, viewSummary, viewTotal, type ViewOrder } from "@/lib/platform/orders-view";
import type { ShopItem, TrackHours } from "@/lib/platform/shop";
import { OrderRail } from "./OrderRail";

// One order in the history: the first item's picture, the number (the one link, which covers the row) over what is in it, the facts
// and a Status. One still on its way is a plate of its own with its rail across the foot; a finished one (`past`) is a row in the plate
// of past orders. A real order shows what was paid. "Ship to" is not stored, so it is not shown.
export function OrderRow({ order, approved, find, past = false }: Readonly<{ order: ViewOrder; approved: TrackHours; find?: (id: string) => ShopItem | null; past?: boolean }>) {
  const first = viewLines(order, approved, find)[0];
  return (
    <li className={past ? "ex-order" : "ex-order pf-plate pf-plate-open"} data-past={past || undefined}>
      <div className="ol-row">
        <span className="ex-thumb">{first ? <ShopPhoto item={first.item} /> : null}</span>
        <div className="ol-what">
          <h3 className="ex-name">
            <Link className="ex-stretch" href={`/dashboard/orders/${order.id}`}>
              Order {order.number}
            </Link>
          </h3>
          <p className="ex-summary">{viewSummary(order, approved, find)}</p>
        </div>
        <dl className="ol-facts">
          <div>
            <dt>Placed</dt>
            <dd>{statusDay(order, "placed") ?? "-"}</dd>
          </div>
          <div>
            <dt>Items</dt>
            <dd>{viewCount(order, approved)}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{viewTotal(order, approved).toLocaleString("en-GB")} Ore</dd>
          </div>
        </dl>
        <Status status={order.cancelled === true ? "cancelled" : order.status} className="ol-state" />
      </div>
      {past ? null : <OrderRail order={order} label={`Progress of order ${order.number}`} />}
    </li>
  );
}
