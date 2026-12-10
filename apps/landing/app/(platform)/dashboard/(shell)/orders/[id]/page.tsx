import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExFlow } from "@/app/_components/platform/expeditions/Flow";
import { ShopPhoto } from "@/app/_components/platform/ShopCard";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/orders-live.css";
import { Callout } from "@/components/ui/Callout";
import { Metric, MetricStrip } from "@/components/ui/Data";
import { Status } from "@/components/ui/Status";
import { CancelOrder } from "@/app/_components/platform/expeditions/CancelOrder";
import { nextStepText, ORDER_STATUSES, orderStatusLabel, statusDay, statusIndex } from "@/lib/platform/orders";
import { viewCount, viewLines, viewTotal } from "@/lib/platform/orders-view";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { requireViewer } from "@/lib/platform/session";
import { orderForViewer, shopOrderingOn } from "@/lib/platform/shop-ordering";
import { cancelOrderAction } from "../actions";

export const metadata: Metadata = { title: "Order - LOADOUT" };

const ore = (value: number) => `${value.toLocaleString("en-GB")} Ore`;

// One order of the signed-in person (the address is the order number in lower case, as in /dashboard/orders/lo-1101): where it
// is on the Placed, Packed, Shipped, Delivered strip, what happens next, and its lines as paid. A cancelled order shows a
// Cancelled status and no strip. The stat sheets show only what is stored: the day it was placed, the items, the total and, once
// it has shipped, the tracking or grant reference. A ship-to address is not stored, so it is not shown. Cancel order is offered only while it is placed and the shop-ordering flag is on. An unknown id,
// or someone else's order, is a plain 404. Local development shows fixture orders for a person with no real ones.
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const [order, progress] = await Promise.all([
    orderForViewer(viewer.id, id),
    getEarnedShopProgress(viewer.id),
  ]);
  if (!order) notFound();
  const { approved } = progress;
  const cancelled = order.cancelled === true;
  const canCancel = !cancelled && order.status === "placed" && order.paid !== undefined && (await shopOrderingOn());

  const lines = viewLines(order, approved);
  const delivered = order.status === "delivered";

  return (
    <div className="ol-detail">
      <div className="pf-crumbs">
        <Link className="pf-back" href="/dashboard/orders">
          <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
          </svg>
          Back to Orders
        </Link>
      </div>

      <header className="ol-head">
        <div className="ol-head-row">
          <h1 className="pf-z-title">Order {order.number}</h1>
          <Status status={cancelled ? "cancelled" : order.status} />
        </div>
        <MetricStrip className="ol-facts">
          <Metric className="pf-paper" label="Placed" value={<span className="pf-z-figure" data-size="md">{statusDay(order, "placed") ?? "-"}</span>} />
          <Metric className="pf-paper" label="Items" value={<span className="pf-z-figure" data-size="md">{viewCount(order, approved)}</span>} />
          <Metric className="pf-paper" label="Total" value={<span className="pf-z-figure" data-size="md">{ore(viewTotal(order, approved))}</span>} />
          {order.tracking ? (
            <Metric
              className="pf-paper ol-tracking"
              label={order.tracking.carrier === "Grant" ? "Grant reference" : "Tracking"}
              value={order.tracking.number}
              hint={order.tracking.carrier && order.tracking.carrier !== "Grant" ? order.tracking.carrier : undefined}
            />
          ) : null}
        </MetricStrip>
      </header>

      {cancelled ? (
        <Callout tone="info" title="Cancelled">
          This order was cancelled. The Ore you paid went back to your balance.
        </Callout>
      ) : (
        <section className="ol-section pf-paper" aria-labelledby="progress-heading">
          <h2 id="progress-heading" className="pf-z-heading">Progress</h2>
          <ExFlow steps={ORDER_STATUSES.map((status) => ({ label: orderStatusLabel(status), note: statusDay(order, status) ?? "Not yet" }))} current={statusIndex(order.status)} complete={delivered} label="Order progress" />
          <p className="ex-closed">{nextStepText(order.status)}</p>
          {canCancel ? (
            <div className="ol-meta-actions">
              <CancelOrder number={order.number} action={cancelOrderAction} />
            </div>
          ) : null}
        </section>
      )}

      <section className="ol-section pf-paper" aria-labelledby="items-heading">
        <h2 id="items-heading" className="pf-z-heading">Items</h2>
        <table className="ol-lines pf-z-table">
          <caption className="pf-sr">Items in order {order.number}</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="ol-right">
                Qty
              </th>
              <th scope="col" className="ol-right">
                Price
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.item.id}>
                <th scope="row">
                  <span className="ol-line-item">
                    <span className="ex-thumb">
                      <ShopPhoto item={line.item} />
                    </span>
                    <Link href={`/dashboard/shop/${line.item.id}`}>{line.item.name}</Link>
                  </span>
                </th>
                <td className="ol-right">{line.quantity}</td>
                <td className="ol-right">{ore(line.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
