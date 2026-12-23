// The next step on an accepted Custom Order: claim, buy, ship, deliver. The server actions check the role, the claim and the
// own-order rule again.
import type { ReactNode } from "react";
import { Details, Field, Input } from "@/reviewer-dash/app/_ui/ui";
import type { DeskStage } from "@/lib/platform/fulfilment-desk";
import { buyCustomDeskOrder, claimCustomDeskOrder, deliverCustomDeskOrder, releaseCustomDeskOrder, shipCustomDeskOrder } from "./actions";
import { DeskForm } from "./DeskForm";

export function CustomSteps({
  orderId,
  stage,
  isClaimer,
  isLead,
  isOwn,
  held,
  claimerName,
  budget,
}: {
  orderId: string;
  stage: DeskStage;
  isClaimer: boolean;
  isLead: boolean;
  isOwn: boolean;
  held: boolean;
  claimerName: string | null;
  budget: string;
}) {
  const order = <input type="hidden" name="order" value={orderId} />;
  const who = claimerName ?? "Another fulfiller";
  let sentence: string;
  let form: ReactNode = null;
  if (stage === "placed") {
    sentence = isOwn ? "This is your own request. Another fulfiller has to take it." : "Accepted and paid for. Claim it to see where it ships.";
    if (!isOwn) form = <DeskForm action={claimCustomDeskOrder} submit="Claim order" pending="Claiming…">{order}</DeskForm>;
  } else if (stage === "sourcing") {
    sentence = isClaimer ? `Buy it for ${budget} or less, then record what you paid.` : `${who} is sourcing this.`;
    if (isClaimer) {
      form = (
        <DeskForm action={buyCustomDeskOrder} submit="Mark ordered" pending="Saving…">
          {order}
          <Field label="Bought from">
            <Input name="supplier" maxLength={80} placeholder="Shop or website" />
          </Field>
          <Field label="What you paid, in US dollars" hint={`Budget ${budget}. Shipping included.`}>
            <Input name="cost" required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" placeholder="0.00" />
          </Field>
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
          <Field label="Carrier">
            <Input name="carrier" maxLength={60} placeholder="For example DHL" />
          </Field>
          <Field label="Tracking number">
            <Input name="tracking" required maxLength={120} className="font-mono" />
          </Field>
        </DeskForm>
      );
    }
  } else if (stage === "shipped") {
    sentence = isLead ? "Shipped. Mark it delivered when it arrives." : "Shipped. An owner or a fulfilment lead marks it delivered.";
    if (isLead) form = <DeskForm action={deliverCustomDeskOrder} submit="Mark delivered" pending="Saving…" confirm="Mark this order delivered? Its shipping address is then deleted.">{order}</DeskForm>;
  } else {
    sentence = "Delivered. Nothing left to do.";
  }

  return (
    <>
      <p className="fd-next-sentence">{sentence}</p>
      {form}
      {(stage === "sourcing" && (isClaimer || isLead)) || (stage === "ordered" && held && isLead) ? (
        <div className="fd-secondary">
          <Details summary="Release this order">
            <p className="hc-caption">The claim ends and anyone can take it. {stage === "sourcing" ? "Nothing has been bought yet." : "The item is already bought, so agree the handover first."}</p>
            <DeskForm action={releaseCustomDeskOrder} submit="Release" pending="Releasing…" variant="outline">{order}</DeskForm>
          </Details>
        </div>
      ) : null}
    </>
  );
}
