import type { Metadata } from "next";
import Link from "next/link";
import { ShopCard } from "@/app/_components/platform/ShopCard";
import { ShopRail } from "@/app/_components/platform/ShopRails";
import { ShopSearch } from "@/app/_components/platform/ShopSearch";
import { WishlistStatus } from "@/app/_components/platform/ShopWishlist";
import { discountForHours, formatDiscount, TRACKS } from "@/lib/platform/progress";
import { getEarnedShopProgress } from "@/lib/platform/earned-shop-progress";
import { readShopSale } from "@/lib/platform/shop-sale-data";
import { saleEndText } from "@/lib/platform/shop-sale";
import { requireViewer } from "@/lib/platform/session";
import { ledgerBalances } from "@/lib/platform/ledger-data";
import { listSaved } from "@/lib/platform/wishlist-data";
import { buyerCatalogue } from "@/lib/platform/shop-catalogue";
import {
  DISCOUNT_CAP_PERCENT,
  filterShopItems,
  ORE_PER_HOUR,
  parseShopPage,
  parseShopQuery,
  recentlyAdded,
  SHOP_TAGS,
  shopHref,
  visibleItems,
  withinReach,
} from "@/lib/platform/shop";
import { trackSlug } from "@/lib/platform/tracks";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import "@/app/_components/platform/shop.css";

export const metadata: Metadata = { title: "Shop - LOADOUT" };

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const raw = await searchParams;
  const query = parseShopQuery(raw);
  const page = parseShopPage(raw);
  const [{ approved, sale }, balance, saved, storedSale, catalogue] = await Promise.all([
    getEarnedShopProgress(viewer.id),
    ledgerBalances(viewer.id),
    listSaved(viewer.id),
    readShopSale(),
    buyerCatalogue(viewer.id),
  ]);
  // The banner shows only while a sale runs (sale is 0 otherwise), with the end from the stored row.
  const saleEnds = storedSale?.endsAt ?? null;
  const ore = balance.available;
  const savedIds = new Set(saved);
  const items = filterShopItems(catalogue.items, query, approved, ore, sale);
  const { shown, total, next } = visibleItems(items, page);
  const filtered = query.q !== "" || query.tag !== null || query.afford;
  const hub = !filtered && page === 1;
  const reach = hub ? withinReach(catalogue.items, approved, ore, sale).slice(0, 8) : [];
  const fresh = hub ? recentlyAdded(catalogue.items) : [];
  const heading = query.tag ?? (query.q ? "Search results" : "All items");

  return (
    <div className="pf-shop-wide">
      <PageHeader title="Shop" lead="Parts, grants and gear, priced in Ore." />
      <WishlistStatus />
      <Callout tone="warning" title="Provisional">
        <p>Catalog items, prices, discounts, level gates, and availability are draft values. Stock and fulfilment are not confirmed.</p>
      </Callout>
      {sale > 0 ? (
        <Callout tone="success" title={`Shop-wide sale: ${sale}% off`}>
          <p>Every item is {sale}% off {saleEndText(saleEnds)}, on top of your level discount and any Field Requisition, up to {DISCOUNT_CAP_PERCENT}% off in all. The prices below include it.{catalogue.items.some((item) => item.reviewerGrant) ? " The Reviewer Food Grant is never discounted." : ""}</p>
        </Callout>
      ) : null}

      <div className="pf-rows">
      <div className="pf-shop-controls">
        <ShopSearch query={query} savedCount={savedIds.size} />
        <div className="pf-shop-legend">
          <p className="pf-shop-legend-label" aria-hidden="true">Your level discount</p>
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
        </div>
      </div>

      <Tabs
        className="pf-shop-chips"
        label="Filter by tag"
        value={query.tag ?? "all"}
        items={[null, ...SHOP_TAGS].map((tag) => ({ key: tag ?? "all", label: tag ?? "All items", href: shopHref({ ...query, tag }) }))}
      />

      {fresh.length > 0 ? (
        <ShopRail title="Recently added">
          {fresh.map((item) => (
            <li key={item.id}>
              <ShopCard item={item} approved={approved} saved={savedIds.has(item.id)} sale={sale} />
            </li>
          ))}
        </ShopRail>
      ) : null}

      {reach.length > 0 ? (
        <ShopRail title="Within reach" seeAllHref={shopHref({ ...query, afford: true })}>
          {reach.map((item) => (
            <li key={item.id}>
              <ShopCard item={item} approved={approved} saved={savedIds.has(item.id)} sale={sale} />
            </li>
          ))}
        </ShopRail>
      ) : null}

      <section className="pf-shop-all" id="all-items" aria-labelledby="all-heading">
        <div className="pf-shop-all-head">
          <h2 id="all-heading" className="pf-z-heading">{heading}</h2>
        </div>

        <p className="pf-shop-count" role="status">
          {filtered ? `${items.length} ${items.length === 1 ? "item matches" : "items match"}.` : `${items.length} ${items.length === 1 ? "item" : "items"}.`}
        </p>

        {items.length === 0 ? (
          query.afford && query.q === "" && query.tag === null ? (
            <EmptyState icon="ore-cart" action={<Button variant="secondary" href={shopHref({ ...query, afford: false })}>Show everything</Button>}>
              Nothing you can afford yet. Every approved hour earns {ORE_PER_HOUR} Ore.
            </EmptyState>
          ) : filtered ? (
            <EmptyState icon="ore-cart" action={<Button variant="secondary" href="/dashboard/shop">Clear the filters</Button>}>No items match.</EmptyState>
          ) : (
            <EmptyState icon="ore-cart">The catalog is empty.</EmptyState>
          )
        ) : (
          <>
            <ul className="pf-shop-grid">
              {shown.map((item) => (
                <li key={item.id}>
                  <ShopCard item={item} approved={approved} saved={savedIds.has(item.id)} sale={sale} />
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
    </div>
  );
}
