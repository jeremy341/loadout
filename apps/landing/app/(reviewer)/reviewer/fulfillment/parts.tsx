// The order page's pieces (brief: .ulpi/design/fulfilment-desk.md). Server components; the forms post through DeskForm.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Badge, Card, CardHeader, Checkbox, Details, Field, Icon, Input, Textarea, buttonClass, formatDate, type Tone } from "@/reviewer-dash/app/_ui/ui";
import { CARRIER_SUGGESTIONS, DESK_STAGE_LABEL, DESK_STEPS, formatUsd, supplierFromUrl, type AddressState, type DeskStage, type NextStep } from "@/lib/platform/fulfilment-desk";
import { COST_PATTERN } from "@/reviewer-dash/lib/amounts";
import type { DeskEvent, DeskShopOrder } from "@/lib/platform/fulfilment-desk-data";
import { DELIVERY_NOTE_MAX, DELIVERY_VALUE_MAX } from "@/lib/platform/delivery-code";
import { shipToLines, type ShipTo } from "@/lib/platform/ship-to";
import { currentEvents } from "@/lib/platform/shop-rules";
import {
  approveDeskBudget,
  cancelDeskOrder,
  claimDeskOrder,
  correctDeskShipment,
  flagDeskOrder,
  markDeskDelivered,
  markDeskOrdered,
  markDeskShipped,
  replaceDeskDelivery,
  sendDeskDelivery,
  takeOverDeskOrder,
  unclaimDeskOrder,
  unfulfilDeskOrder,
} from "./actions";
import { DeskForm } from "./DeskForm";

export const ALREADY_BOUGHT = "Already bought: cancel the supplier order or keep the item.";

const STAGE_TONE: Record<DeskStage, Tone> = {
  placed: "warning",
  sourcing: "info",
  ordered: "info",
  shipped: "cyan",
  delivered: "success",
  cancelled: "neutral",
};

export function StageBadge({ stage }: { stage: DeskStage }) {
  return <Badge tone={STAGE_TONE[stage]}>{DESK_STAGE_LABEL[stage]}</Badge>;
}

// ---- Steps: this one order's progress, in words ----

function reachedAt(order: DeskShopOrder, step: DeskStage): Date | null {
  // Steps before an undone shipment no longer count.
  const current = currentEvents(order.events);
  const undone = order.events.some((event) => event.status === "unfulfilled");
  const first = (status: string) => current.find((event) => event.status === status)?.at ?? null;
  switch (step) {
    case "placed":
      return order.createdAt;
    case "sourcing":
      return undone ? (order.claim?.since ?? null) : order.firstClaimAt;
    case "ordered":
      return first("packed");
    case "shipped":
      return first("shipped");
    case "delivered":
      return first("delivered");
    default:
      return null;
  }
}

export function Steps({ order }: { order: DeskShopOrder }) {
  const cancelledAt = order.events.find((event) => event.status === "cancelled")?.at ?? null;
  const steps = DESK_STEPS.map((step) => ({ step, at: reachedAt(order, step) }));
  const visible = order.stage === "cancelled" ? steps.filter((step) => step.at !== null) : steps;
  return (
    <ol className="fd-steps" aria-label="Progress">
      {visible.map(({ step, at }) => (
        <li key={step} data-done={at ? "true" : undefined} aria-current={order.stage === step ? "step" : undefined}>
          <span className="fd-step-mark" aria-hidden="true">{at ? <Icon glyph="checkmark" size={16} /> : null}</span>
          <span className="fd-step-name">{DESK_STAGE_LABEL[step]}</span>
          <span className="fd-step-at">{at ? formatDate(at) : <><span className="sr-only">not yet</span><span aria-hidden="true">—</span></>}</span>
        </li>
      ))}
      {order.stage === "cancelled" ? (
        <li data-done="true" data-cancelled="true" aria-current="step">
          <span className="fd-step-mark" aria-hidden="true"><Icon glyph="view-close" size={16} /></span>
          <span className="fd-step-name">Cancelled</span>
          <span className="fd-step-at">{cancelledAt ? formatDate(cancelledAt) : null}</span>
        </li>
      ) : null}
    </ol>
  );
}

// ---- Ship to ----

function slackLink(slackId: string | null): string | null {
  return slackId ? `https://hackclub.slack.com/team/${slackId}` : null;
}

export function ShipToPanel({ state, order, removedAs }: { state: AddressState; order: DeskShopOrder; removedAs: "delivered" | "cancelled" | null }) {
  const slack = slackLink(order.buyer.slackId);
  let body: ReactNode;
  if (state === "hidden") {
    body = (
      <p>
        Claim this order to see where it ships. Country: <strong>{order.country ?? "not given"}</strong>.
      </p>
    );
  } else if (state === "removed") {
    body = <p>The address was deleted when this order was {removedAs ?? "closed"}.</p>;
  } else if (state === "available" && order.shipTo) {
    body = (
      <>
        <address className="fd-address">
          {shipToLines(order.shipTo).map((line, index) => (
            <span key={index}>{line}</span>
          ))}
        </address>
        <p className="hc-caption">From the buyer&apos;s Hack Club Auth account when they ordered. Deleted when the order is delivered or cancelled.</p>
        {/* No prefetch: opening the label is recorded as a view of the address. */}
        <Link href={`/fulfillment/label/${order.number.toLowerCase()}`} prefetch={false} className={buttonClass("outline", "sm")}>
          <Icon glyph="docs" size={16} />
          Shipping label (A6)
        </Link>
      </>
    );
  } else {
    body = (
      <>
        <p>
          <strong>Address not available.</strong> Hack Club Auth did not share one for this order. Ask the buyer in Slack before you ship.
        </p>
        <p>
          {slack ? (
            <a href={slack} className="hc-link" target="_blank" rel="noopener noreferrer">
              Message {order.buyer.handle ? `@${order.buyer.handle}` : order.buyer.displayName} on Slack
            </a>
          ) : (
            <>No Slack account is linked. Handle: {order.buyer.handle ? `@${order.buyer.handle}` : "none"}.</>
          )}
        </p>
      </>
    );
  }
  return (
    <section className="fd-panel" aria-labelledby="fd-shipto-title">
      <h2 id="fd-shipto-title" className="hc-heading text-base">Ship to</h2>
      <div className="fd-panel-body" data-state={state}>{body}</div>
    </section>
  );
}

// The A6 label, on its own page. Rendered only when the address is available to this viewer; printing that page shows only it.
export function ShippingLabel({ order, address }: { order: DeskShopOrder; address: ShipTo }) {
  return (
    <div className="fd-label" role="region" aria-label="Shipping label">
      <p className="fd-label-brand">LOADOUT</p>
      <p className="fd-label-to">Ship to</p>
      <div className="fd-label-address">
        {shipToLines(address).map((line, index) => (
          <p key={index}>{line}</p>
        ))}
      </div>
      <p className="fd-label-foot">
        {order.number} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
      </p>
    </div>
  );
}

// ---- History ----

const EVENT_LABEL: Record<string, string> = {
  placed: "Placed",
  packed: "Ordered from a supplier",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled and refunded",
  flagged: "Flagged over budget",
  flag_cleared: "Approved over budget",
  unfulfilled: "Shipment undone",
};

// Closed by default: the steps above already say where the order is, so this is for who did what.
export function History({ events }: { events: DeskEvent[] }) {
  return (
    <Details summary={`History (${events.length})`}>
      <ol className="fd-history">
        {events.map((event, index) => (
          <li key={index}>
            <span>
              {EVENT_LABEL[event.status] ?? event.status}
              {event.approvedCents !== null ? `, up to ${formatUsd(event.approvedCents)}` : ""}
            </span>
            <span className="hc-caption">
              {event.actor ? `${event.actor} · ` : ""}
              {formatDate(event.at)}
            </span>
          </li>
        ))}
      </ol>
    </Details>
  );
}

// ---- Next step ----

function OrderField({ order }: { order: DeskShopOrder }) {
  return <input type="hidden" name="order" value={order.number} />;
}

function Secondary({ summary, children }: { summary: string; children: ReactNode }) {
  return <Details summary={summary}>{children}</Details>;
}

// The fields of a link or code. Never pre-filled: a sent one is not read back to staff.
function DeliveryFields() {
  return (
    <>
      <Field label="Link or code" hint="Only the buyer can read it.">
        <Input name="value" required maxLength={DELIVERY_VALUE_MAX} autoComplete="off" spellCheck={false} className="font-mono" />
      </Field>
      <Field label="How to use it (optional)">
        <Input name="note" maxLength={DELIVERY_NOTE_MAX} />
      </Field>
    </>
  );
}

// Every step other than the primary one, behind one disclosure.
export function OtherActions({ children }: { children: ReactNode }) {
  return (
    <div className="fd-other">
      <Details summary="Other actions">
        <div className="fd-secondary">{children}</div>
      </Details>
    </div>
  );
}

export function CostField({ label, hint, name = "cost", required = true }: { label: string; hint: string; name?: string; required?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <Input name={name} required={required} inputMode="decimal" pattern={COST_PATTERN} placeholder={required ? "0.00" : undefined} />
    </Field>
  );
}

export function CarrierField({ defaultValue = "" }: { defaultValue?: string }) {
  const list = useId();
  return (
    <Field label="Carrier">
      <Input name="carrier" maxLength={60} list={list} autoComplete="off" defaultValue={defaultValue} placeholder="For example DHL" />
      <datalist id={list}>
        {CARRIER_SUGGESTIONS.map((carrier) => (
          <option key={carrier} value={carrier} />
        ))}
      </datalist>
    </Field>
  );
}

function ApproveForm({ order, variant }: { order: DeskShopOrder; variant?: "outline" }) {
  return (
    <DeskForm action={approveDeskBudget} submit="Approve over budget" pending="Approving…" variant={variant}>
      <OrderField order={order} />
      <CostField name="amount" label="Most that may be spent, in US dollars" hint={`The budget is ${formatUsd(order.budgetCents)}. A purchase above this amount is refused.`} />
    </DeskForm>
  );
}

export function NextStepPanel({ order, next }: { order: DeskShopOrder; next: NextStep }) {
  const budget = formatUsd(order.budgetCents);
  const limit = formatUsd(Math.max(order.budgetCents, order.approvedCents ?? 0));
  const paidHint = limit === budget ? `Budget ${budget}.` : `Approved up to ${limit} (budget ${budget}).`;
  // Where the team priced it, as a starting point the fulfiller can change.
  const supplier = order.supplier ?? order.lines.map((line) => supplierFromUrl(line.priceSourceUrl)).find(Boolean) ?? "";
  const primary = (() => {
    switch (next.primary) {
      case "claim":
        return <DeskForm action={claimDeskOrder} submit="Claim order" pending="Claiming…"><OrderField order={order} /></DeskForm>;
      case "mark_ordered":
        return (
          <DeskForm action={markDeskOrdered} submit="Mark ordered" pending="Saving…">
            <OrderField order={order} />
            <Field label="Bought from">
              <Input name="supplier" maxLength={80} placeholder="Shop or website" defaultValue={supplier} />
            </Field>
            <CostField label="What you paid, in US dollars" hint={`${paidHint} Shipping included.`} />
          </DeskForm>
        );
      case "approve_budget":
        return <ApproveForm order={order} />;
      case "mark_shipped":
        return (
          <DeskForm action={markDeskShipped} submit="Mark shipped" pending="Saving…">
            <OrderField order={order} />
            <CarrierField />
            <Field label="Tracking number">
              <Input name="tracking" required maxLength={120} className="font-mono" />
            </Field>
          </DeskForm>
        );
      case "mark_delivered":
        return <DeskForm action={markDeskDelivered} submit="Mark delivered" pending="Saving…" confirm="Mark this order delivered? Its shipping address is then deleted."><OrderField order={order} /></DeskForm>;
      case "send_delivery":
        return (
          <DeskForm action={sendDeskDelivery} submit="Send to the buyer" pending="Sending…">
            <OrderField order={order} />
            <DeliveryFields />
            {order.status === "placed" ? (
              <CostField label="What you paid, in US dollars" hint={paidHint} />
            ) : null}
          </DeskForm>
        );
      default:
        return null;
    }
  })();
  const anySecondary = next.flag || next.approve || next.takeOver || next.cancel || next.correct || next.unclaim || next.unfulfil || next.replace;

  return (
    <Card className="fd-next">
      <CardHeader title="Next step" />
      <p className="fd-next-sentence">{next.sentence}</p>
      {order.flagged && order.flagNote ? <p className="hc-caption">Flag note: {order.flagNote}</p> : null}
      {order.claim ? <p className="hc-caption">Claimed by {order.claim.name} since {formatDate(order.claim.since)}.</p> : null}
      {!order.claim && order.handledByName && (order.stage === "shipped" || order.stage === "delivered") ? <p className="hc-caption">Handled by {order.handledByName}.</p> : null}
      {primary}
      {anySecondary ? (
        <OtherActions>
          {next.flag ? (
            <Secondary summary="Flag over budget">
              <DeskForm action={flagDeskOrder} submit="Flag for an owner" pending="Flagging…" variant="outline">
                <OrderField order={order} />
                <Field label="Supplier and lowest price you found">
                  <Textarea name="note" required minLength={10} maxLength={500} rows={3} />
                </Field>
              </DeskForm>
            </Secondary>
          ) : null}
          {next.approve ? (
            <Secondary summary="Approve over budget">
              <ApproveForm order={order} variant="outline" />
            </Secondary>
          ) : null}
          {next.takeOver ? (
            <Secondary summary="Take over this order">
              <p className="hc-caption">The claim moves to you. {order.claim?.name ?? "The current fulfiller"} stops holding it.</p>
              <DeskForm action={takeOverDeskOrder} submit="Take over" pending="Taking over…" variant="outline"><OrderField order={order} /></DeskForm>
            </Secondary>
          ) : null}
          {next.unclaim ? (
            <Secondary summary="Release this order">
              <p className="hc-caption">The claim ends and anyone can take the order. Nothing has been bought yet.</p>
              <DeskForm action={unclaimDeskOrder} submit="Release" pending="Releasing…" variant="outline"><OrderField order={order} /></DeskForm>
            </Secondary>
          ) : null}
          {next.replace ? (
            <Secondary summary="Replace the link or code">
              <DeskForm action={replaceDeskDelivery} submit="Replace" pending="Saving…" variant="outline">
                <OrderField order={order} />
                <DeliveryFields />
                <Field label="Why"><Textarea name="reason" required minLength={10} maxLength={500} rows={2} /></Field>
              </DeskForm>
            </Secondary>
          ) : null}
          {next.unfulfil ? (
            <Secondary summary="Undo the shipment">
              <p className="hc-caption">
                For a lost or wrong parcel, or a mistake. The order goes back to placed. The fulfiller keeps the Ore already paid and is paid
                again when it is sent again. The buyer is not refunded.{order.stage === "delivered" && !order.noParcel ? " The address was already deleted, so ask the buyer for it again." : ""}
              </p>
              <DeskForm action={unfulfilDeskOrder} submit="Undo shipment" pending="Undoing…" variant="danger">
                <OrderField order={order} />
                <Field label="Why"><Textarea name="reason" required minLength={10} maxLength={500} rows={2} /></Field>
                <Checkbox name="confirm" value="yes" required label="Yes, undo this shipment" />
              </DeskForm>
            </Secondary>
          ) : null}
          {next.correct ? (
            <Secondary summary="Correct shipment details">
              <DeskForm action={correctDeskShipment} submit="Save correction" pending="Saving…" variant="outline">
                <OrderField order={order} />
                <input type="hidden" name="expectedStatus" value={order.status} />
                <input type="hidden" name="confirm" value="yes" />
                <CarrierField defaultValue={order.tracking?.carrier ?? ""} />
                <Field label="Tracking number"><Input name="tracking" maxLength={120} defaultValue={order.tracking?.number ?? ""} className="font-mono" /></Field>
                <Field label="Bought from"><Input name="supplier" maxLength={80} defaultValue={order.supplier ?? ""} /></Field>
                <CostField label="Cost in US dollars" hint="Leave blank to keep it." required={false} />
                <Field label="Why"><Textarea name="reason" required minLength={10} maxLength={500} rows={2} /></Field>
              </DeskForm>
            </Secondary>
          ) : null}
          {next.cancel ? (
            <Secondary summary="Cancel and refund">
              <p className="hc-caption">Refunds {order.totalOre.toLocaleString("en-GB")} Ore, puts the stock back and deletes the address.</p>
              {order.status === "packed" ? <p className="hc-caption"><strong>{ALREADY_BOUGHT}</strong></p> : null}
              {order.claim ? <p className="hc-caption">{order.claim.name} is told.</p> : null}
              <DeskForm action={cancelDeskOrder} submit="Cancel and refund" pending="Cancelling…" variant="danger" confirm={order.status === "packed" ? `${ALREADY_BOUGHT} Cancel and refund anyway?` : undefined}>
                <OrderField order={order} />
                <input type="hidden" name="expectedStatus" value={order.status} />
                <Field label="Reason" hint="The buyer reads this.">
                  <Textarea name="reason" required minLength={10} maxLength={500} rows={2} />
                </Field>
                <Checkbox name="confirm" value="yes" required label="Yes, cancel this order and refund the buyer" />
              </DeskForm>
            </Secondary>
          ) : null}
        </OtherActions>
      ) : null}
    </Card>
  );
}
