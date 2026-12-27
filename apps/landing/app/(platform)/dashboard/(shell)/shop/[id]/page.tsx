import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrePrice, ShopPhoto, ShopTags } from "@/app/_components/platform/ShopCard";
import { RequisitionChoice } from "@/app/_components/platform/RequisitionChoice";
import { ShopOrderForm } from "@/app/_components/platform/expeditions/ShopOrderForm";
import { WishlistButton, WishlistStatus } from "@/app/_components/platform/ShopWishlist";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { Status } from "@/components/ui/Status";
import { formatDiscount } from "@/lib/platform/progress";
import { COUPON_LEVELS, requisitionOffer, requisitionReasonText, requisitionsAvailable, requisitionsEarned } from "@/lib/platform/requisitions";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { requireViewer, sessionShipTo } from "@/lib/platform/session";
import { openShipTo, shipToLines } from "@/lib/platform/ship-to";
import { availabilityOf, hoursOfWork, lockFor, priceFor } from "@/lib/platform/shop";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import { ORDER_MAX_QUANTITY } from "@/lib/platform/shop-rules";
import { shopOrderingOn } from "@/lib/platform/shop-ordering";
import { listSaved } from "@/lib/platform/wishlist-data";
import { placeOrderAction } from "./actions";
import "@/app/_components/platform/orders-live.css";
import "@/app/_components/platform/shop.css";

export const metadata: Metadata = { title: "Item - LOADOUT" };

const ore = (value: number) => `${value.toLocaleString("en-GB")} Ore`;

// One proposed item. The photo as a cut-out sticker on the page and the About sheet on the left; on the right a price column that stays in view (
// base price, level discount, final price, and what a Field Requisition would add), on one sheet with alternating rows.
// There is no Related rail: it was removed on purpose. Availability is a Status only where the data has it (Limited, Locked). While the
// shop-ordering flag is off there is nothing to buy, so the one primary button says so and why. With it on, the one primary button is
// Order (quantity 1 to 10, the chosen requisition). Under it, in both states, the wishlist control: a save reserves nothing, so it
// works with ordering off too.
export default async function ShopItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  const raw = await searchParams;
  const item = (await buyerCatalogue(viewer.id)).find(id);
  if (!item || item.offShelf) notFound();
  const { soldOut, left } = availabilityOf(item);

  const [ordering, savedIds, progress] = await Promise.all([
    shopOrderingOn(),
    listSaved(viewer.id),
    getEarnedShopProgress(viewer.id),
  ]);
  const saved = savedIds.includes(item.id);
  const { approved, usedRequisitions, sale } = progress;
  const price = priceFor(item, approved, sale);
  const lock = lockFor(item, approved);
  const offer = requisitionOffer(item, price, requisitionsAvailable(requisitionsEarned(approved), usedRequisitions));
  const wanted = (Array.isArray(raw.requisition) ? raw.requisition[0] : raw.requisition) === "1";
  const using = offer.eligible && wanted;
  const final = using ? offer.priceWith : price.final;
  const reason = requisitionReasonText(offer.reason);
  const noParcel = item.delivery === "digital";
  // The buyer's own address, shown back to them before they spend anything. Only read when there is something to order and post.
  const address = ordering && !noParcel && !soldOut && !lock ? openShipTo(await sessionShipTo(viewer.id)) : null;
  const maxQuantity = item.personal ? 1 : Math.max(1, Math.min(ORDER_MAX_QUANTITY, item.grantsLeft ?? item.stock ?? ORDER_MAX_QUANTITY));
  // Only when the builder simply has none yet: say how one is earned, from the same level table the offer uses.
  const unlock = offer.reason === "no_requisition_available" ? `You earn one at each coupon level in a track: LV.${COUPON_LEVELS.join(", ")}.` : null;

  return (
    <>
      <div className="pf-crumbs">
        <Link className="pf-back" href="/dashboard/shop">
          <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
          </svg>
          Back to Shop
        </Link>
      </div>

      <Callout tone="warning" title="Provisional">
        <p>Catalog details, price, level gates, and availability are draft values. Stock and fulfilment are not confirmed.</p>
      </Callout>

      <div className="pf-shop-item">
        <div className="pf-shop-item-photo">
          <div className="pf-shop-frame">
            <ShopPhoto item={item} large />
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
            <span className="pf-shop-kind">{item.personal ? `Only for you · ${item.kind}` : item.reviewerGrant ? `Reviewers only · ${item.kind}` : item.kind}</span>
            <h1 className="pf-z-title" data-long="">{item.name}</h1>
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

            <h2 id="price-heading" className="pf-z-heading">Your price</h2>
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
              <RequisitionChoice useRequisition={using} available={offer.available} reason={offer.eligible ? null : reason} unlock={unlock} ordering={ordering} />
            )}

            {ordering && soldOut ? (
              <>
                <Button variant="primary" size="lg" className="pf-shop-order" aria-disabled="true" aria-describedby="shop-order-why">
                  Sold out
                </Button>
                <p className="pf-hint" id="shop-order-why">None are left. Save it to your wishlist to find it again.</p>
              </>
            ) : ordering && !lock ? (
              <ShopOrderForm
                itemId={item.id}
                requestKey={randomUUID()}
                name={item.name}
                requisition={using}
                action={placeOrderAction}
                unit={price.final}
                saving={using ? price.final - offer.priceWith : 0}
                maxQuantity={maxQuantity}
                noParcel={noParcel}
                address={address ? shipToLines(address) : null}
              />
            ) : ordering ? null : (
              <Button variant="primary" size="lg" className="pf-shop-order" aria-disabled="true" aria-describedby="shop-order-why">
                Order opens later
              </Button>
            )}
            <WishlistButton itemId={item.id} name={item.name} saved={saved} className="pf-shop-wish" />
            <WishlistStatus />
            <p className="pf-shop-closed" id={ordering ? undefined : "shop-order-why"}>
              {ordering ? null : <>Ordering opens in a later release. This is a proposed item at a draft price. </>}
              <Link href="/docs/pricing">How prices are worked out</Link>
            </p>
          </section>
        </div>

        <div className="pf-shop-item-more">
          <section className="pf-shop-about pf-paper" aria-labelledby="about-heading">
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
    </>
  );
}
