import Image from "next/image";
import Link from "next/link";
import { discountForHours, formatDiscount, TRACKS } from "@/lib/platform/progress";
import { saleEndText } from "@/lib/platform/shop-sale";
import {
  DISCOUNT_CAP_PERCENT,
  filterShopItems,
  ORE_PER_HOUR,
  SHOP_TAGS,
  shopHref,
  visibleItems,
  type ShopItem,
  type ShopQuery,
  type TrackHours,
} from "@/lib/platform/shop";
import { trackSlug } from "@/lib/platform/tracks";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { ShopCard } from "./ShopCard";
import { ShopGoal, type ShopGoalData } from "./ShopGoal";
import { ShopNote } from "./ShopNote";
import { ShopSearch } from "./ShopSearch";
import { Star, WishlistStatus } from "./ShopWishlist";
import "./shop.css";

type Props = {
  items: readonly ShopItem[];
  query: ShopQuery;
  page: number;
  approved: TrackHours;
  // Ore that can be spent now, and Ore still in review.
  available: number;
  pending: number;
  saved: readonly string[];
  // The shop-wide sale in percent, 0 when none is running, and when it ends.
  sale: number;
  saleEnds: Date | null;
  goal: ShopGoalData;
};

// The balance beside the title: what can be spent, and under it what is still in review.
function ShopBalance({ available, pending }: Readonly<{ available: number; pending: number }>) {
  return (
    <p className="pf-shop-balance">
      <span className="pf-shop-balance-now">
        <Image className="pf-ore-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
        <b>{available.toLocaleString("en-GB")}</b> <span>Ore</span>
      </span>
      {pending > 0 ? <span className="pf-shop-balance-wait">{pending.toLocaleString("en-GB")} more in review</span> : null}
    </p>
  );
}

function LevelDiscounts({ approved }: Readonly<{ approved: TrackHours }>) {
  return (
    <details className="pf-shop-levels">
      <summary>Level discounts</summary>
      <ul className="pf-shop-discounts" aria-label="Your level discount by track">
        {TRACKS.map((track) => (
          <li key={track} data-track={trackSlug(track)}>
            <Link href={`/dashboard/tracks/${trackSlug(track)}`}>
              <span className="pf-shop-discount-name">{track}</span>{" "}
              <span className="pf-shop-discount-value">{formatDiscount(discountForHours(approved[track]))} off</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function NothingFound({ query, filtered }: Readonly<{ query: ShopQuery; filtered: boolean }>) {
  if (query.afford && query.q === "" && query.tag === null) {
    return (
      <EmptyState icon="ore-cart" action={<Button variant="secondary" href={shopHref({ ...query, afford: false })}>Show everything</Button>}>
        Nothing you can afford yet. Every approved hour earns {ORE_PER_HOUR} Ore.
      </EmptyState>
    );
  }
  if (filtered) return <EmptyState icon="ore-cart" action={<Button variant="secondary" href="/dashboard/shop">Clear the filters</Button>}>No items match.</EmptyState>;
  return <EmptyState icon="ore-cart">The catalog is empty.</EmptyState>;
}

// The Shop list as it is drawn. It loads nothing: the page passes in the catalogue, the builder's hours, Ore and saved items. The
// filters come before the pinned goal, so they stay in the same place when a filter hides the goal.
export function ShopView({ items: catalogue, query, page, approved, available, pending, saved, sale, saleEnds, goal }: Readonly<Props>) {
  const savedIds = new Set(saved);
  const items = filterShopItems(catalogue, query, approved, available, sale);
  const { shown, total, next } = visibleItems(items, page);
  const filtered = query.q !== "" || query.tag !== null || query.afford;
  const heading = query.tag ?? (query.q ? "Search results" : "All items");
  const noun = items.length === 1 ? "item" : "items";

  return (
    <div className="pf-shop">
      <PageHeader
        art="rewards"
        title="Shop"
        lead={<ShopNote tag="Provisional">Items and prices are drafts. Stock and fulfilment are not confirmed.</ShopNote>}
        action={<ShopBalance available={available} pending={pending} />}
      />
      <WishlistStatus />
      {sale > 0 ? (
        <p className="pf-shop-sale">
          <ShopNote tag={`Sale: ${sale}% off`} tone="success">
            Every item, {saleEndText(saleEnds)}, on top of your level discount and any Field Requisition, up to {DISCOUNT_CAP_PERCENT}% in all. Prices include it.
            {catalogue.some((item) => item.reviewerGrant) ? " The Reviewer Food Grant is never discounted." : ""}
          </ShopNote>
        </p>
      ) : null}

      <div className="pf-shop-controls">
        <Tabs
          className="pf-shop-chips"
          label="Filter by tag"
          value={query.tag ?? "all"}
          items={[null, ...SHOP_TAGS].map((tag) => ({ key: tag ?? "all", label: tag ?? "All items", href: shopHref({ ...query, tag }) }))}
        />
        <ShopSearch query={query} />
      </div>

      {!filtered && page === 1 ? <ShopGoal goal={goal} available={available} pending={pending} /> : null}

      <section className="pf-shop-all" id="all-items" aria-labelledby="all-heading">
        <h2 id="all-heading" className="pf-sr">{heading}</h2>
        <div className="pf-shop-meta">
          <p className="pf-shop-count" role="status">
            {filtered ? `${items.length} ${noun} ${items.length === 1 ? "matches" : "match"}.` : `${items.length} ${noun}.`}
          </p>
          <LevelDiscounts approved={approved} />
          <Link className="pf-shop-saved" href="/dashboard/orders?tab=wishlist">
            <Star filled />
            <span>Saved {savedIds.size}</span>
          </Link>
        </div>

        {items.length === 0 ? (
          <NothingFound query={query} filtered={filtered} />
        ) : (
          <>
            <ul className="pf-shop-grid">
              {shown.map((item) => (
                <li key={item.id}>
                  <ShopCard item={item} approved={approved} saved={savedIds.has(item.id)} ore={available} sale={sale} />
                </li>
              ))}
            </ul>
            <div className="pf-shop-more">
              <span>
                Showing {shown.length} of {total}
              </span>
              {next ? (
                <Button variant="secondary" href={shopHref(query, next)} scroll={false}>
                  Show more
                </Button>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
