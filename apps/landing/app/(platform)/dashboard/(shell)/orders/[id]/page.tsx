import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderRail } from "@/app/_components/platform/expeditions/OrderRail";
import { ShopPhoto } from "@/app/_components/platform/ShopCard";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/orders-live.css";
import { Status } from "@/components/ui/Status";
import { CancelOrder } from "@/app/_components/platform/expeditions/CancelOrder";
import { PageNote } from "@/app/_components/platform/PageNote";
import { nextStepText, ORDERS, statusDay } from "@/lib/platform/orders";
import { isDeliveryLink } from "@/lib/platform/delivery-code";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { viewCount, viewLines, viewTotal } from "@/lib/platform/orders-view";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { requireViewer } from "@/lib/platform/session";
import { orderForViewer, shopOrderingOn } from "@/lib/platform/shop-ordering";
import { cancelOrderAction } from "../actions";

export const metadata: Metadata = { title: "Order - LOADOUT" };

const ore = (value: number) => `${value.toLocaleString("en-GB")} Ore`;

// One order of the signed-in person (the address is the order number in lower case, as in /dashboard/orders/lo-1101): where it
// is on its rail (Placed, Packed, Shipped, Delivered), what happens next, and its lines as paid. A cancelled order shows a
// Cancelled status, where its rail stopped and that the Ore went back. The facts line shows only what is stored: the day it was placed, the items, the total and, once
// it has shipped, the tracking or grant reference. A ship-to address is not shown here. An order with nothing to post shows its link
// or code once it is sent (only to its buyer), and one staff cancelled shows their reason. Cancel order is offered only while it is
// placed, nobody has claimed it and the shop-ordering flag is on. An unknown id,
// or someone else's order, is a plain 404. Local development shows fixture orders for a person with no real ones.
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const [order, progress, catalogue] = await Promise.all([
    orderForViewer(viewer.id, id),
    getEarnedShopProgress(viewer.id),
    buyerCatalogue(viewer.id),
  ]);
  if (!order) notFound();
  const { approved } = progress;
  const cancelled = order.cancelled === true;
  const sample = ORDERS.some((fixture) => fixture === order);
  const cancellable = !cancelled && order.status === "placed" && order.paid !== undefined && (await shopOrderingOn());
  const canCancel = cancellable && !order.claimed && !order.sentBefore;

  const lines = viewLines(order, approved, catalogue.find);
  const open = order.status === "placed" || order.status === "packed";
  const next = !order.noParcel
    ? nextStepText(order.status)
    : open
      ? "Nothing is posted. Your link or code appears here once the team sends it."
      : "Sent. There is nothing to wait for in the post.";
  const link = order.delivery?.value && isDeliveryLink(order.delivery.value) ? order.delivery.value : null;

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
            <dd>{ore(viewTotal(order, approved))}</dd>
          </div>
          {order.tracking ? (
            <div className="ol-tracking">
              <dt>{order.tracking.carrier === "Grant" ? "Grant reference" : "Tracking"}</dt>
              <dd>
                {order.tracking.number}
                {order.tracking.carrier && order.tracking.carrier !== "Grant" ? <span className="ol-carrier"> {order.tracking.carrier}</span> : null}
              </dd>
            </div>
          ) : null}
        </dl>
        {sample ? <PageNote label="Sample preview">This order is an example, not yours.</PageNote> : null}
      </header>

      <section className="ol-section pf-paper" aria-labelledby="progress-heading">
        <h2 id="progress-heading" className="pf-z-heading">Progress</h2>
        <OrderRail days order={order} label="Order progress" />
        <p className="ex-closed">{cancelled ? "This order was cancelled. The Ore you paid went back to your balance." : next}</p>
        {cancelled && order.cancelReason ? <p className="ex-closed">Reason from the team: {order.cancelReason}</p> : null}
        {cancellable && order.sentBefore ? <p className="ex-closed">This order was sent once, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.</p> : null}
        {cancellable && order.claimed && !order.sentBefore ? <p className="ex-closed">Someone is already sourcing this order, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.</p> : null}
        {canCancel ? (
          <div className="ol-meta-actions">
            <CancelOrder number={order.number} action={cancelOrderAction} />
          </div>
        ) : null}
      </section>

      {order.delivery ? (
        <section className="ol-section" aria-labelledby="delivery-heading">
          <h2 id="delivery-heading" className="pf-z-heading">{order.delivery.value ? "Your link or code" : "How it was sent"}</h2>
          {link ? (
            <p>
              <a className="ol-code" href={link} target="_blank" rel="noopener noreferrer">
                {link}
              </a>
            </p>
          ) : order.delivery.value ? (
            <p className="ol-code">{order.delivery.value}</p>
          ) : null}
          {order.delivery.note ? <p>{order.delivery.note}</p> : null}
          {order.delivery.value ? <p className="ex-closed">Keep it to yourself: anyone who has it can use it.</p> : null}
        </section>
      ) : null}

      <section className="ol-section" aria-labelledby="items-heading">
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
                    {line.item.offShelf ? line.item.name : <Link href={`/dashboard/shop/${line.item.id}`}>{line.item.name}</Link>}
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
