import Link from "next/link";
import { DataList, DataRow } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Status } from "@/components/ui/Status";
import type { FormState } from "@/lib/platform/actions";
import { nextStepText, statusDay } from "@/lib/platform/orders";
import { viewCount, viewLines, viewTotal, type ViewOrder } from "@/lib/platform/orders-view";
import type { ShopItem, TrackHours } from "@/lib/platform/shop";
import { BackLink } from "./BackLink";
import { CancelOrder } from "./expeditions/CancelOrder";
import { OrderRail } from "./expeditions/OrderRail";
import { PageNote } from "./PageNote";
import { ShopPhoto } from "./ShopCard";
import "./expeditions.css";
import "./orders-live.css";
import "./records.css";

type Props = {
  order: ViewOrder;
  approved: TrackHours;
  find?: (id: string) => ShopItem | null;
  // A fixture order in local development.
  sample?: boolean;
  // Whether what was sent is an address to open, not a code.
  deliveryIsLink?: boolean;
  // Given while ordering is on. Without it nothing about cancelling is said.
  cancelAction?: (prev: FormState, formData: FormData) => Promise<FormState>;
};

const ore = (value: number) => `${value.toLocaleString("en-GB")} Ore`;

function nextLine(order: ViewOrder): string {
  if (order.cancelled) return "This order was cancelled. The Ore you paid went back to your balance.";
  if (!order.noParcel) return nextStepText(order.status);
  return order.status === "placed" || order.status === "packed"
    ? "Nothing is posted. Your link or code appears here once the team sends it."
    : "Sent. There is nothing to wait for in the post.";
}

// Cancel order is offered only while a real order is placed and nobody has claimed or sent it.
function Cancelling({ order, cancelAction }: Readonly<Pick<Props, "order" | "cancelAction">>) {
  if (!cancelAction || order.cancelled || order.status !== "placed" || order.paid === undefined) return null;
  if (order.sentBefore) return <p className="ex-closed">This order was sent once, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.</p>;
  if (order.claimed) return <p className="ex-closed">Someone is already sourcing this order, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.</p>;
  return (
    <div className="ol-meta-actions">
      <CancelOrder number={order.number} action={cancelAction} />
    </div>
  );
}

function Delivery({ delivery, isLink }: Readonly<{ delivery: NonNullable<ViewOrder["delivery"]>; isLink: boolean }>) {
  const { value, note } = delivery;
  return (
    <section className="pf-rec-plate pf-plate" aria-labelledby="delivery-heading">
      <h2 id="delivery-heading" className="pf-z-heading">{value ? "Your link or code" : "How it was sent"}</h2>
      {value ? (
        <p className="ol-code">
          {isLink ? <a href={value} target="_blank" rel="noopener noreferrer">{value}</a> : value}
        </p>
      ) : null}
      {note ? <p>{note}</p> : null}
      {value ? <p className="ex-closed">Keep it to yourself: anyone who has it can use it.</p> : null}
    </section>
  );
}

// One order: what happens next, the rail (the one torn sheet), the link or code of an order with nothing to post, the lines as paid,
// and the stored facts beside them. A ship-to address is not shown here.
export function OrderView({ order, approved, find, sample = false, deliveryIsLink = false, cancelAction }: Readonly<Props>) {
  const tracking = order.tracking;
  return (
    <>
      <BackLink href="/dashboard/orders">Back to Orders</BackLink>
      <PageHeader title={`Order ${order.number}`} lead={nextLine(order)} action={<Status status={order.cancelled ? "cancelled" : order.status} />} />

      <div className="pf-rec-page">
        <div className="pf-rec-main">
          {sample ? <PageNote label="Sample preview">This order is an example, not yours.</PageNote> : null}
          <section className="pf-rec-plate pf-paper" aria-labelledby="progress-heading">
            <h2 id="progress-heading" className="pf-z-heading">Progress</h2>
            <OrderRail days order={order} label="Order progress" />
            {order.cancelled && order.cancelReason ? <p className="ex-closed">Reason from the team: {order.cancelReason}</p> : null}
            <Cancelling order={order} cancelAction={cancelAction} />
          </section>

          {order.delivery ? <Delivery delivery={order.delivery} isLink={deliveryIsLink} /> : null}

          <section className="ol-items pf-rec-plate pf-plate" aria-labelledby="items-heading">
            <h2 id="items-heading" className="pf-z-heading">Items</h2>
            <table className="ol-lines">
              <caption className="pf-sr">Items in order {order.number}</caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="ol-right">Qty</th>
                  <th scope="col" className="ol-right">Price</th>
                </tr>
              </thead>
              <tbody>
                {viewLines(order, approved, find).map((line) => (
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

        <div className="pf-rec-side">
          <div className="pf-rec-plate pf-plate">
            <DataList>
              <DataRow mono label="Placed">{statusDay(order, "placed") ?? "-"}</DataRow>
              <DataRow mono label="Items">{viewCount(order, approved)}</DataRow>
              <DataRow mono label="Total">{ore(viewTotal(order, approved))}</DataRow>
              {tracking ? (
                <DataRow mono label={tracking.carrier === "Grant" ? "Grant reference" : "Tracking"} meta={tracking.carrier && tracking.carrier !== "Grant" ? tracking.carrier : undefined}>
                  {tracking.number}
                </DataRow>
              ) : null}
            </DataList>
          </div>
        </div>
      </div>
    </>
  );
}
