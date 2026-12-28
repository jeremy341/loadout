import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Status } from "@/components/ui/Status";
import type { FormState } from "@/lib/platform/actions";
import { formatDiscount } from "@/lib/platform/progress";
import { COUPON_LEVELS, requisitionOffer, requisitionReasonText, type RequisitionCounts } from "@/lib/platform/requisitions";
import { availabilityOf, hoursOfWork, lockFor, priceFor, type ShopItem, type TrackHours } from "@/lib/platform/shop";
import { BackLink } from "./BackLink";
import { ShopOrderForm } from "./expeditions/ShopOrderForm";
import { RequisitionChoice } from "./RequisitionChoice";
import { kindLabel, OrePrice, ShopTags, ShopTile } from "./ShopCard";
import { ShopNote } from "./ShopNote";
import { WishlistButton, WishlistStatus } from "./ShopWishlist";
import "./orders-live.css";
import "./shop.css";

type Props = {
  item: ShopItem;
  approved: TrackHours;
  // The shop-wide sale in percent, 0 when none is running.
  sale: number;
  // The builder's unused Field Requisitions, and whether the address asks for one (?requisition=1).
  requisitions: RequisitionCounts;
  wanted: boolean;
  saved: boolean;
  // What the order form needs. Null while ordering is closed.
  order: {
    requestKey: string;
    action: (prev: FormState, formData: FormData) => Promise<FormState>;
    maxQuantity: number;
    // The buyer's own address lines, or null when there is none to show.
    address: readonly string[] | null;
  } | null;
};

const ore = (value: number) => `${value.toLocaleString("en-GB")} Ore`;

// One proposed item. The photo and About plates on the left; on the right the one torn sheet, a price column that stays in view (base
// price, level discount, final price, and what a Field Requisition would add).
// There is no Related rail: it was removed on purpose. Availability is a Status only where the data has it (Limited, Locked). While the
// shop-ordering flag is off there is nothing to buy, so the one primary button says so and why. With it on, the one primary button is
// Order (quantity 1 to 10, the chosen requisition). Under it, in both states, the wishlist control: a save reserves nothing, so it
// works with ordering off too.
export function ShopItemView({ item, approved, sale, requisitions, wanted, saved, order }: Readonly<Props>) {
  const { soldOut, left } = availabilityOf(item);
  const price = priceFor(item, approved, sale);
  const lock = lockFor(item, approved);
  const offer = requisitionOffer(item, price, requisitions);
  const using = offer.eligible && wanted;
  const final = using ? offer.priceWith : price.final;
  const reason = requisitionReasonText(offer.reason);
  const noParcel = item.delivery === "digital";
  // Only when the builder simply has none yet: say how one is earned, from the same level table the offer uses.
  const unlock = offer.reason === "no_requisition_available" ? `You earn one at each coupon level in a track: LV.${COUPON_LEVELS.join(", ")}.` : null;

  return (
    <div className="pf-shop">
      <BackLink href="/dashboard/shop">Back to Shop</BackLink>
      <PageHeader title={item.name} lead={<ShopNote tag="Provisional">Details, price and level gates are drafts. Stock and fulfilment are not confirmed.</ShopNote>} />

      <div className="pf-shop-item">
        <div className="pf-shop-item-photo">
          <div className="pf-shop-frame pf-plate">
            <ShopTile item={item} large />
          </div>
          {item.credit ? (
            <p className="pf-shop-credit">
              Photo: {item.credit.by}, {item.credit.licence}, via{" "}
              <a href={item.credit.url} target="_blank" rel="noopener noreferrer">
                Wikimedia Commons
              </a>
            </p>
          ) : null}
        </div>

        <div className="pf-shop-item-side">
          <section className="pf-shop-buy pf-paper" aria-labelledby="price-heading">
            <h2 id="price-heading" className="pf-z-heading">Your price</h2>
            <span className="pf-shop-kind">{kindLabel(item)}</span>
            {item.limited || lock || soldOut ? (
              <span className="pf-shop-states">
                {soldOut ? <Status status="sold-out" /> : item.limited ? <Status status="limited" /> : null}
                {lock ? <Status status="locked" /> : null}
              </span>
            ) : null}
            {left !== null ? <p className="pf-hint">{left} left</p> : null}
            {item.grantsLeft ? <p className="pf-hint">You have {item.grantsLeft} to use.</p> : null}
            <OrePrice base={price.base} final={final} large />
            <p className="pf-hint">That is about {hoursOfWork(final)} approved hours of work.</p>

            {lock ? (
              <Callout tone="info" title="Locked">
                <p role="note">
                  Needs {lock.track} LV.{lock.level}. {lock.hoursToGo} more approved hours in {lock.track} to unlock it.
                </p>
              </Callout>
            ) : null}

            <DataList className="pf-shop-lines">
              <DataRow mono label="Base price">
                {ore(price.base)}
              </DataRow>
              <DataRow mono label={price.track ? `${price.track} level discount` : item.reviewerGrant ? "Reviewer grant" : item.tracks.length === 0 ? "General item" : "Level discount"}>
                {price.track ? `−${formatDiscount(price.percent - price.sale)}` : item.tracks.length === 0 ? (price.sale > 0 ? "No level discount" : "No discount") : "None yet"}
              </DataRow>
              {price.sale > 0 ? (
                <DataRow mono label="Shop-wide sale">
                  −{formatDiscount(price.sale)}
                </DataRow>
              ) : null}
              {using ? (
                <DataRow mono label="Field Requisition">
                  −{formatDiscount(offer.percentWith - price.percent)}
                </DataRow>
              ) : null}
              <DataRow mono className="pf-shop-total" label="You pay">
                {ore(final)}
              </DataRow>
            </DataList>
            {using ? <p className="pf-hint">You save {ore(price.final - offer.priceWith)} more with the requisition.</p> : null}

            {item.reviewerGrant ? null : (
              <RequisitionChoice useRequisition={using} available={offer.available} reason={offer.eligible ? null : reason} unlock={unlock} ordering={Boolean(order)} />
            )}

            {order && soldOut ? (
              <>
                <Button variant="primary" size="lg" className="pf-shop-order" aria-disabled="true" aria-describedby="shop-order-why">
                  Sold out
                </Button>
                <p className="pf-hint" id="shop-order-why">None are left. Save it to your wishlist to find it again.</p>
              </>
            ) : order && !lock ? (
              <ShopOrderForm
                itemId={item.id}
                requestKey={order.requestKey}
                name={item.name}
                requisition={using}
                action={order.action}
                unit={price.final}
                saving={using ? price.final - offer.priceWith : 0}
                maxQuantity={order.maxQuantity}
                noParcel={noParcel}
                address={order.address}
              />
            ) : order ? null : (
              <Button variant="primary" size="lg" className="pf-shop-order" aria-disabled="true" aria-describedby="shop-order-why">
                Order opens later
              </Button>
            )}
            <WishlistButton itemId={item.id} name={item.name} saved={saved} className="pf-shop-wish" />
            <WishlistStatus />
            <p className="pf-shop-closed" id={order ? undefined : "shop-order-why"}>
              {order ? null : <>Ordering opens in a later release. This is a proposed item at a draft price. </>}
              <Link href="/docs/pricing">How prices are worked out</Link>
            </p>
          </section>
        </div>

        <div className="pf-shop-item-more">
          <section className="pf-shop-about pf-plate" aria-labelledby="about-heading">
            <h2 id="about-heading" className="pf-z-heading">About</h2>
            <p className="pf-project-lead">{item.blurb}</p>
            <DataList className="pf-shop-facts">
              <DataRow label="Kind">{item.kind}</DataRow>
              <DataRow label="Tags">
                <ShopTags item={item} />
              </DataRow>
            </DataList>
          </section>
        </div>
      </div>
    </div>
  );
}
