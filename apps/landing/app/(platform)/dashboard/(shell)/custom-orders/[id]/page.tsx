import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrePrice } from "@/app/_components/platform/ShopCard";
import { CustomOrderRequestForm } from "@/app/_components/platform/custom-orders/RequestForm";
import { CustomOrderResponseForm } from "@/app/_components/platform/custom-orders/ResponseForm";
import "@/app/_components/platform/custom-orders/custom-orders.css";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import { customOrdersEnabled, CUSTOM_ORDERS_CLOSED_NOTICE } from "@/lib/platform/custom-orders";
import { customOrderForParticipant, customOrderRequisitionsForPerson } from "@/lib/platform/custom-orders-data";
import { customStage } from "@/lib/platform/fulfilment-desk-data";
import { formatOre } from "@/lib/platform/ledger";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Custom Order - LOADOUT" };

const labels: Record<string, string> = {
  submitted: "Submitted",
  changes_requested: "Changes requested",
  quoted: "Quote ready",
  accepted: "Accepted",
  declined: "Declined by staff",
  offer_declined: "Quote declined",
  cancelled: "Cancelled and refunded",
  ordered: "Ordered from a supplier",
  shipped: "Shipped",
  delivered: "Delivered",
};

function DateLabel({ value }: { value: Date }) {
  return <time dateTime={value.toISOString()}>{value.toISOString().slice(0, 10)}</time>;
}

export default async function CustomOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const order = await customOrderForParticipant(viewer.id, id);
  if (!order) notFound();
  const enabled = customOrdersEnabled();
  const stage = customStage({ ...order, claimedById: null });
  const statusKey = stage && stage !== "placed" ? stage : order.status;
  const quote = order.currentQuote;
  const available = quote?.requisitionEligible ? await customOrderRequisitionsForPerson(viewer.id) : null;
  const canUseRequisition = Boolean(quote?.requisitionEligible && available && quote.tracks.some((track) => (available[track as keyof typeof available] ?? 0) > 0));
  const changesNote = [...order.events].reverse().find((event) => event.toStatus === "changes_requested")?.note;
  const declinedNote = [...order.events].reverse().find((event) => event.toStatus === "declined")?.note;
  const cancelledNote = [...order.events].reverse().find((event) => event.toStatus === "cancelled")?.note;

  return (
    <div className="pf-co-page">
      <div className="pf-crumbs">
        <Link className="pf-back" href="/dashboard/custom-orders">
          <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
          </svg>
          Back to Custom Orders
        </Link>
      </div>
      <PageHeader title="Custom Orders" lead="Request details, status, and quote history." />
      {!enabled ? <Callout title="Deferred until after the first run">{CUSTOM_ORDERS_CLOSED_NOTICE}</Callout> : null}
      {enabled ? <Callout title="Staging workflow">An accepted quote records an Ore debit here. It does not place an external supplier order or guarantee delivery.</Callout> : null}

      <div className="pf-co-detail">
        <section className="pf-paper pf-z-sheet" aria-labelledby="custom-order-request-heading">
          <div className="pf-co-record-head">
            <h2 id="custom-order-request-heading" className="pf-z-heading">{order.itemName ?? "Request details removed"}</h2>
            <span className="pf-co-status">{labels[statusKey] ?? "Request status"}</span>
          </div>
          <dl className="pf-co-dl">
            <div><dt>Supplier</dt><dd>{order.supplierUrl ? <a href={order.supplierUrl} target="_blank" rel="noopener noreferrer">Open supplier link</a> : "Removed"}</dd></div>
            <div><dt>Key specifications</dt><dd>{order.specifications ?? "Removed"}</dd></div>
            <div><dt>Technical use</dt><dd>{order.technicalUse ?? "Removed"}</dd></div>
            {order.projectUrl ? <div><dt>Project link</dt><dd><a href={order.projectUrl} target={order.projectUrl.startsWith("https:") ? "_blank" : undefined} rel={order.projectUrl.startsWith("https:") ? "noopener noreferrer" : undefined}>{order.projectUrl}</a></dd></div> : null}
            <div><dt>Country</dt><dd>{order.country ?? "Removed"}</dd></div>
            <div><dt>Submitted</dt><dd><DateLabel value={order.createdAt} /></dd></div>
          </dl>
        </section>

        {order.status === "changes_requested" && enabled ? (
          <>
            <Callout title="Changes requested">{changesNote ?? "Staff asked you to update this request."}</Callout>
            <CustomOrderRequestForm orderId={order.id} values={order} />
          </>
        ) : null}
        {order.status === "cancelled" ? (
          <Callout tone="warning" title="This order was cancelled">
            Your Ore and any Requisition went back to you.{cancelledNote ? ` Reason: ${cancelledNote}` : ""}
          </Callout>
        ) : null}
        {order.status === "declined" && declinedNote ? <Callout tone="warning" title="Staff declined this request">{declinedNote}</Callout> : null}

        {quote ? (
          <section className="pf-paper pf-z-sheet" aria-labelledby="custom-order-quote-heading">
            <h2 id="custom-order-quote-heading" className="pf-z-heading">Quote version {quote.version}</h2>
            {order.status === "declined" ? (
              <p>Staff declined the request, so this quote can no longer be accepted. No Ore was charged.</p>
            ) : (
              <Callout title="Provisional quote">The working discount rules are still provisional. If you accept, the debit uses the total shown here.</Callout>
            )}
            {order.quotes.length > 1 ? <p>This is the current quote. Earlier versions remain in the history below.</p> : null}
            <div className="pf-co-quote">
              <dl className="pf-co-dl">
                <div><dt>Exact item</dt><dd>{quote.exactItem}</dd></div>
                <div><dt>Base Ore price</dt><dd className="pf-co-num">{formatOre(quote.baseOre)}</dd></div>
                <div><dt>Working level discount</dt><dd>{quote.discountPercent}%: {quote.discountNote}</dd></div>
                <div className="pf-co-total"><dt>Price without a Requisition</dt><dd><OrePrice base={quote.priceWithoutRequisitionOre} final={quote.priceWithoutRequisitionOre} /></dd></div>
                <div><dt>Requisition eligibility</dt><dd>{quote.requisitionNote}</dd></div>
                {quote.requisitionEligible ? <div className="pf-co-total"><dt>Price with one eligible Requisition</dt><dd><OrePrice base={quote.priceWithRequisitionOre} final={quote.priceWithRequisitionOre} /></dd></div> : null}
                <div><dt>Delivery terms</dt><dd>{quote.deliveryTerms}</dd></div>
              </dl>
            </div>
            {order.status === "accepted" && order.acceptance ? (
              <Callout tone="success" title="Accepted quote">{formatOre(order.acceptance.totalOre)} was debited from your confirmed balance.</Callout>
            ) : null}
            {order.status === "quoted" && enabled ? (
              <CustomOrderResponseForm
                orderId={order.id}
                quoteId={quote.id}
                priceWithoutRequisitionOre={quote.priceWithoutRequisitionOre}
                priceWithRequisitionOre={quote.priceWithRequisitionOre}
                requisitionAvailable={canUseRequisition}
              />
            ) : null}
            {order.quotes.length > 1 ? (
              <div>
                <h3 className="pf-z-heading">Earlier quote versions</h3>
                <ol className="pf-co-history">
                  {order.quotes.filter((entry) => entry.id !== quote.id).map((entry) => (
                    <li key={entry.id}>
                      <strong>Version {entry.version}: {entry.exactItem}</strong>
                      <span>{formatOre(entry.priceWithoutRequisitionOre)} without a Requisition</span>
                      <span>{entry.discountNote}</span>
                      <span className="pf-co-muted">Issued <DateLabel value={entry.createdAt} /></span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </section>
        ) : null}

        {order.status === "accepted" ? (
          <section className="pf-paper pf-z-sheet" aria-labelledby="custom-order-delivery-heading">
            <h2 id="custom-order-delivery-heading" className="pf-z-heading">Delivery</h2>
            <p>
              {order.deliveredAt
                ? "Delivered."
                : order.shippedAt
                  ? "Shipped. Delivery time depends on your region."
                  : order.orderedAt
                    ? "Bought from a supplier. It ships next."
                    : "Waiting for a fulfiller to buy it."}
            </p>
            {order.trackingNumber ? <p>Tracking: {order.carrier ? `${order.carrier} ` : ""}<span className="pf-co-num">{order.trackingNumber}</span></p> : null}
          </section>
        ) : null}

        <section className="pf-paper pf-z-sheet" aria-labelledby="custom-order-history-heading">
          <h2 id="custom-order-history-heading" className="pf-z-heading">Status history</h2>
          <ol className="pf-co-history">
            {order.events.map((event) => (
              <li key={event.id}>
                <strong>{labels[event.toStatus] ?? "Request updated"}</strong>
                <span className="pf-co-muted"><DateLabel value={event.createdAt} /></span>
                {event.note ? <span>{event.note}</span> : null}
                {event.quoteVersion ? <span>Quote version {event.quoteVersion}</span> : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
