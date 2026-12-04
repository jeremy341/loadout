import Link from "next/link";
import { ShopPhoto } from "@/app/_components/platform/ShopCard";
import { Status } from "@/components/ui/Status";
import { ORDER_STATUSES, orderStatusLabel, statusDay, statusIndex } from "@/lib/platform/orders";
import { viewCount, viewLines, viewSummary, viewTotal, type ViewOrder } from "@/lib/platform/orders-view";
import type { TrackHours } from "@/lib/platform/shop";
import { ExFlow } from "./Flow";

// One order in the history, as a sheet: the order number (the one link, which covers the sheet) beside the facts (when it was placed,
// the total in Ore, how many items), then the first item's picture as a sticker with what is in it and a Status, and the numbered
// steps. A real order shows what was paid; a cancelled one shows Cancelled and no strip. "Ship to" is not stored, so it is not shown.
export function OrderRow({ order, approved }: Readonly<{ order: ViewOrder; approved: TrackHours }>) {
  const first = viewLines(order, approved)[0];
  const cancelled = order.cancelled === true;
  const placed = statusDay(order, "placed");
  return (
    <li className="ex-row ex-order pf-paper">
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
          <p className="ex-summary">{viewSummary(order, approved)}</p>
          <Status status={cancelled ? "cancelled" : order.status} />
        </div>
      </div>
      {cancelled ? null : (
        <ExFlow
          compact
          steps={ORDER_STATUSES.map((status) => ({ label: orderStatusLabel(status) }))}
          current={statusIndex(order.status)}
          complete={order.status === "delivered"}
          label={`Progress of order ${order.number}`}
        />
      )}
    </li>
  );
}
