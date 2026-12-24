import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { audit } from "@/reviewer-dash/lib/audit";
import { labelView, parseDeskRef } from "@/lib/platform/fulfilment-desk";
import { deskShopOrder } from "@/lib/platform/fulfilment-desk-data";
import { ShippingLabel } from "../../parts";
import { PrintLabelButton } from "../../PrintLabelButton";
import "../../desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shipping label" };

const NO_LABEL = {
  unavailable: "Address not available, so there is no label. Ask the buyer in Slack before you ship.",
  removed: "The address was deleted when this order was closed, so there is no label.",
  no_parcel: "Nothing in this order is sent as a parcel, so there is no label.",
} as const;

// The A6 shipping label of one shop order, for the fulfiller who claimed it or an owner. Views and refusals are audited with the
// order only, never the address.
export default async function ShippingLabelPage({ params }: { params: Promise<{ ref: string }> }) {
  const access = await requirePage("fulfiller");
  const ref = parseDeskRef((await params).ref);
  if (ref?.kind !== "shop") notFound();
  const order = await deskShopOrder(ref.number, { personId: access.session.personId, isOwner: access.isOwner });
  const view = labelView(order && { stage: order.stage, canSee: order.canSeeBuyer, hasAddress: order.shipTo !== null, noParcel: order.noParcel });
  const record = { action: "fulfillment.label_view", slackId: access.session.slackId, target: `order:${ref.number}` };
  if (!order || view === "not_found") {
    await audit({ ...record, result: "denied" });
    notFound();
  }
  if (view === "available") await audit({ ...record, result: "ok" });

  return (
    <div className="fd-page">
      <Link href={`/fulfillment/${order.number.toLowerCase()}`} className="hc-link fd-back">
        ← {order.number}
      </Link>
      <header className="fd-order-head">
        <h1 className="hc-title">Label for {order.number}</h1>
      </header>
      {view === "available" && order.shipTo ? (
        <>
          <div className="fd-label-actions">
            <PrintLabelButton />
            <span className="hc-caption">A6, 105 × 148 mm. Print at actual size.</span>
          </div>
          <ShippingLabel order={order} address={order.shipTo} />
        </>
      ) : view !== "available" ? (
        <p>{NO_LABEL[view]}</p>
      ) : null}
    </div>
  );
}
