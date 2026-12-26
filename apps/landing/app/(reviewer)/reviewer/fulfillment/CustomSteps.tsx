// The next step on an accepted Custom Order: claim, buy, ship, deliver. The server actions check the role, the claim and the
// own-order rule again.
import type { ReactNode } from "react";
import { Details, Field, Input } from "@/reviewer-dash/app/_ui/ui";
import type { DeskStage } from "@/lib/platform/fulfilment-desk";
import { ALREADY_BOUGHT, CarrierField, CostField, OtherActions } from "./parts";
import { buyCustomDeskOrder, cancelCustomDeskOrder, claimCustomDeskOrder, deliverCustomDeskOrder, releaseCustomDeskOrder, shipCustomDeskOrder } from "./actions";
import { DeskForm } from "./DeskForm";

export function CustomSteps({
  orderId,
  stage,
  isClaimer,
  isLead,
  isOwn,
  mayCancel,
  held,
  claimerName,
  budget,
  canSee,
  supplier,
}: {
  orderId: string;
  stage: DeskStage;
  isClaimer: boolean;
  isLead: boolean;
  isOwn: boolean;
  /** An owner, on someone else's order that has not shipped. */
  mayCancel: boolean;
  held: boolean;
  claimerName: string | null;
  budget: string;
  /** The viewer already sees where it ships (the claimer or an owner). */
  canSee: boolean;
  /** Suggested "Bought from", from the requested supplier link. */
  supplier: string;
}) {
  const order = <input type="hidden" name="order" value={orderId} />;
  const who = claimerName ?? "Another fulfiller";
  let sentence: string;
  let form: ReactNode = null;
  if (stage === "placed") {
    sentence = isOwn ? "This is your own request. Another fulfiller has to take it." : canSee ? "Accepted and paid for. Claim it to buy and send it." : "Accepted and paid for. Claim it to see where it ships.";
    if (!isOwn) form = <DeskForm action={claimCustomDeskOrder} submit="Claim order" pending="Claiming…">{order}</DeskForm>;
  } else if (stage === "sourcing") {
    sentence = isClaimer ? `Buy it for ${budget} or less, then record what you paid.` : `${who} is sourcing this.`;
    if (isClaimer) {
      form = (
        <DeskForm action={buyCustomDeskOrder} submit="Mark ordered" pending="Saving…">
          {order}
          <Field label="Bought from">
            <Input name="supplier" maxLength={80} placeholder="Shop or website" defaultValue={supplier} />
          </Field>
          <CostField label="What you paid, in US dollars" hint={`Budget ${budget}. Shipping included.`} />
        </DeskForm>
      );
    }
  } else if (stage === "ordered") {
    sentence = isClaimer ? "Bought. Ship it and add the tracking number." : held ? `${who} has bought this and will ship it.` : "Bought, but nobody holds it. Claim it to ship it.";
    if (!held && !isOwn) form = <DeskForm action={claimCustomDeskOrder} submit="Claim order" pending="Claiming…">{order}</DeskForm>;
    if (isClaimer) {
      form = (
        <DeskForm action={shipCustomDeskOrder} submit="Mark shipped" pending="Saving…">
          {order}
          <CarrierField />
          <Field label="Tracking number">
            <Input name="tracking" required maxLength={120} className="font-mono" />
          </Field>
        </DeskForm>
      );
    }
  } else if (stage === "shipped") {
    sentence = isLead ? "Shipped. Mark it delivered when it arrives." : "Shipped. An owner or a fulfilment lead marks it delivered.";
    if (isLead) form = <DeskForm action={deliverCustomDeskOrder} submit="Mark delivered" pending="Saving…" confirm="Mark this order delivered? Its shipping address is then deleted.">{order}</DeskForm>;
  } else if (stage === "cancelled") {
    sentence = "Cancelled. The Ore and any Requisition went back to the buyer.";
  } else {
    sentence = "Delivered. Nothing left to do.";
  }

  const mayRelease = (stage === "sourcing" && (isClaimer || isLead)) || (stage === "ordered" && held && isLead);

  return (
    <>
      <p className="fd-next-sentence">{sentence}</p>
      {form}
      {mayCancel || mayRelease ? (
        <OtherActions>
          {mayRelease ? (
            <Details summary="Release this order">
              <p className="hc-caption">The claim ends and anyone can take it. {stage === "sourcing" ? "Nothing has been bought yet." : "The item is already bought, so agree the handover first."}</p>
              <DeskForm action={releaseCustomDeskOrder} submit="Release" pending="Releasing…" variant="outline">{order}</DeskForm>
            </Details>
          ) : null}
          {mayCancel ? (
            <Details summary="Cancel and refund">
              <p className="hc-caption">The buyer gets their Ore and Requisition back and can read your reason.</p>
              {stage === "ordered" ? <p className="hc-caption"><strong>{ALREADY_BOUGHT}</strong></p> : null}
              {held ? <p className="hc-caption">{who} is told.</p> : null}
              <DeskForm action={cancelCustomDeskOrder} submit="Cancel and refund" pending="Cancelling…" variant="outline" confirm={stage === "ordered" ? `${ALREADY_BOUGHT} Cancel and refund anyway?` : "Cancel this Custom Order and refund the buyer?"}>
                {order}
                <Field label="Reason">
                  <Input name="reason" required minLength={10} maxLength={500} />
                </Field>
              </DeskForm>
            </Details>
          ) : null}
        </OtherActions>
      ) : null}
    </>
  );
}
