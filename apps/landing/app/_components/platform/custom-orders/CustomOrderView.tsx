import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CUSTOM_ORDERS_CLOSED_NOTICE } from "@/lib/platform/custom-orders";
import { formatOre } from "@/lib/platform/ledger";
import { BackLink } from "../BackLink";
import { PageNote } from "../PageNote";
import { OrePrice } from "../ShopCard";
import "../records.css";
import "./custom-orders.css";
import { DayLabel } from "./DayLabel";
import { CustomOrderRequestForm } from "./RequestForm";
import { RequestStatus, requestStatusLabel } from "./RequestStatus";
import { CustomOrderResponseForm } from "./ResponseForm";

type Quote = {
  id: string;
  version: number;
  exactItem: string;
  baseOre: number;
  discountPercent: number;
  discountNote: string;
  priceWithoutRequisitionOre: number;
  requisitionEligible: boolean;
  requisitionNote: string;
  priceWithRequisitionOre: number;
  deliveryTerms: string;
  createdAt: Date;
};

export type CustomOrderDetail = {
  id: string;
  itemName: string | null;
  status: string;
  country: string | null;
  supplierUrl: string | null;
  specifications: string | null;
  technicalUse: string | null;
  projectUrl: string | null;
  createdAt: Date;
  orderedAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  trackingNumber: string | null;
  carrier: string | null;
  currentQuote: Quote | null;
  quotes: readonly Quote[];
  events: readonly { id: string; toStatus: string; note: string | null; quoteVersion: number | null; createdAt: Date }[];
  acceptance: { totalOre: number } | null;
};

type Props = {
  order: CustomOrderDetail;
  // The order's status, or how far an accepted one has got.
  stage: string;
  enabled: boolean;
  // A matching Field Requisition is there to use on the current quote.
  canUseRequisition: boolean;
};

const lastNote = (order: CustomOrderDetail, status: string) => [...order.events].reverse().find((event) => event.toStatus === status)?.note;

// What the builder needs to know before anything else: changes asked for, a cancellation, or a refusal.
function Notice({ order, enabled }: Readonly<Pick<Props, "order" | "enabled">>) {
  const note = lastNote(order, order.status);
  if (order.status === "changes_requested" && enabled) return <Callout title="Changes requested">{note ?? "Staff asked you to update this request."}</Callout>;
  if (order.status === "cancelled") {
    return (
      <Callout tone="warning" title="This order was cancelled">
        Your Ore and any Requisition went back to you.{note ? ` Reason: ${note}` : ""}
      </Callout>
    );
  }
  if (order.status === "declined" && note) return <Callout tone="warning" title="Staff declined this request">{note}</Callout>;
  return null;
}

function EarlierQuotes({ quotes }: Readonly<{ quotes: readonly Quote[] }>) {
  return (
    <div>
      <h3 className="pf-z-heading">Earlier quote versions</h3>
      <ol className="pf-co-history pf-rec-list">
        {quotes.map((quote) => (
          <li key={quote.id}>
            <strong>Version {quote.version}: {quote.exactItem}</strong>
            <span>{formatOre(quote.priceWithoutRequisitionOre)} without a Requisition</span>
            <span>{quote.discountNote}</span>
            <span className="pf-co-muted">Issued <DayLabel value={quote.createdAt} /></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CurrentQuote({ order, quote, enabled, canUseRequisition }: Readonly<Omit<Props, "stage"> & { quote: Quote }>) {
  const earlier = order.quotes.filter((entry) => entry.id !== quote.id);
  return (
    <section className="pf-co-quote pf-rec-plate pf-paper" aria-labelledby="custom-order-quote-heading">
      <h2 id="custom-order-quote-heading" className="pf-z-heading">Quote version {quote.version}</h2>
      {order.status === "declined" ? (
        <p>Staff declined the request, so this quote can no longer be accepted. No Ore was charged.</p>
      ) : (
        <PageNote label="Provisional quote">The working discount rules are still provisional. If you accept, the debit uses the total shown here.</PageNote>
      )}
      <DataList className="pf-co-dl">
        <DataRow label="Exact item">{quote.exactItem}</DataRow>
        <DataRow label="Base Ore price" mono>{formatOre(quote.baseOre)}</DataRow>
        <DataRow label="Working level discount">{quote.discountPercent}%: {quote.discountNote}</DataRow>
        <DataRow label="Price without a Requisition" className="pf-co-total"><OrePrice base={quote.priceWithoutRequisitionOre} final={quote.priceWithoutRequisitionOre} /></DataRow>
        <DataRow label="Requisition eligibility">{quote.requisitionNote}</DataRow>
        {quote.requisitionEligible ? <DataRow label="Price with one eligible Requisition" className="pf-co-total"><OrePrice base={quote.priceWithRequisitionOre} final={quote.priceWithRequisitionOre} /></DataRow> : null}
        <DataRow label="Delivery terms">{quote.deliveryTerms}</DataRow>
      </DataList>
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
      {earlier.length > 0 ? <EarlierQuotes quotes={earlier} /> : null}
    </section>
  );
}

function RequestFacts({ order }: Readonly<{ order: CustomOrderDetail }>) {
  const { supplierUrl, projectUrl } = order;
  const outside = projectUrl?.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {};
  return (
    <section className="pf-rec-plate pf-plate" aria-labelledby="custom-order-request-heading">
      <h2 id="custom-order-request-heading" className="pf-z-heading">Your request</h2>
      <DataList>
        <DataRow label="Supplier">{supplierUrl ? <a href={supplierUrl} target="_blank" rel="noopener noreferrer">Open supplier link</a> : "Removed"}</DataRow>
        <DataRow label="Key specifications">{order.specifications ?? "Removed"}</DataRow>
        <DataRow label="Technical use">{order.technicalUse ?? "Removed"}</DataRow>
        {projectUrl ? <DataRow label="Project link"><a href={projectUrl} {...outside}>{projectUrl}</a></DataRow> : null}
        <DataRow label="Country">{order.country ?? "Removed"}</DataRow>
      </DataList>
    </section>
  );
}

function deliveryLine({ deliveredAt, shippedAt, orderedAt }: CustomOrderDetail): string {
  if (deliveredAt) return "Delivered.";
  if (shippedAt) return "Shipped. Delivery time depends on your region.";
  return orderedAt ? "Bought from a supplier. It ships next." : "Waiting for a fulfiller to buy it.";
}

// One Custom Order request: the current quote (the one torn sheet) or the form when changes are asked for, then what was asked for;
// beside them delivery and the history.
export function CustomOrderView({ order, stage, enabled, canUseRequisition }: Readonly<Props>) {
  const quote = order.currentQuote;
  return (
    <div className="pf-co-page">
      <BackLink href="/dashboard/custom-orders">Back to Custom Orders</BackLink>
      <PageHeader title={order.itemName ?? "Request details removed"} lead={<>Requested <DayLabel value={order.createdAt} /></>} action={<RequestStatus status={stage} />} />
      {enabled ? (
        <PageNote label="Staging workflow">An accepted quote records an Ore debit here. It does not place an external supplier order or guarantee delivery.</PageNote>
      ) : (
        <PageNote label="Deferred until after the first run">{CUSTOM_ORDERS_CLOSED_NOTICE}</PageNote>
      )}
      <Notice order={order} enabled={enabled} />

      <div className="pf-rec-page">
        <div className="pf-rec-main">
          {order.status === "changes_requested" && enabled ? <CustomOrderRequestForm orderId={order.id} values={order} /> : null}
          {quote ? <CurrentQuote order={order} quote={quote} enabled={enabled} canUseRequisition={canUseRequisition} /> : null}
          <RequestFacts order={order} />
        </div>
        <div className="pf-rec-side">
          {order.status === "accepted" ? (
            <section className="pf-rec-plate pf-plate" aria-labelledby="custom-order-delivery-heading">
              <h2 id="custom-order-delivery-heading" className="pf-z-heading">Delivery</h2>
              <p>{deliveryLine(order)}</p>
              {order.trackingNumber ? <p>Tracking: {order.carrier ? `${order.carrier} ` : ""}<span className="pf-co-num">{order.trackingNumber}</span></p> : null}
            </section>
          ) : null}
          <section className="pf-rec-plate pf-plate" aria-labelledby="custom-order-history-heading">
            <h2 id="custom-order-history-heading" className="pf-z-heading">Status history</h2>
            <ol className="pf-co-history pf-rec-list">
              {order.events.map((event) => (
                <li key={event.id}>
                  <strong>{requestStatusLabel(event.toStatus, "Request updated")}</strong>
                  <span className="pf-co-muted"><DayLabel value={event.createdAt} />{event.quoteVersion ? `, quote version ${event.quoteVersion}` : ""}</span>
                  {event.note ? <span>{event.note}</span> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
