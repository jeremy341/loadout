import Image from "next/image";
import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { availabilityOf, hoursOfWork, lockFor, priceFor, type ShopItem, type TrackHours } from "@/lib/platform/shop";
import { formatDiscount } from "@/lib/platform/progress";
import { trackSlug } from "@/lib/platform/tracks";
import { WishlistButton } from "./ShopWishlist";
import "./shop.css";

// The product photo, or a pixel sprite for items that have none; the large photo on an item page is the zine's cut-out sticker. The name sits beside it, so it is decoration.
export function ShopPhoto({ item, large = false }: Readonly<{ item: ShopItem; large?: boolean }>) {
  return (
    <div className={["pf-shop-photo", large ? "pf-shop-photo-lg" : "", item.logo ? `pf-shop-logo pf-shop-logo-${item.logo}` : ""].filter(Boolean).join(" ")}>
      <Image
        className={item.icon ? "pf-shop-sprite" : large && !item.logo ? "pf-z-sticker" : undefined}
        src={item.photo}
        alt=""
        width={item.width}
        height={item.height}
        sizes={large ? "(min-width: 900px) 480px, 100vw" : "(min-width: 900px) 320px, (min-width: 560px) 50vw, 100vw"}
        unoptimized={item.icon}
      />
    </div>
  );
}

// An item's tags: the tracks it relates to, each written in its track's ink, or General for everyone. Plain text, not badges.
export function ShopTags({ item, max }: Readonly<{ item: ShopItem; max?: number }>) {
  const shown = max ? item.tracks.slice(0, max) : item.tracks;
  const more = item.tracks.length - shown.length;
  return (
    <ul className={max ? "pf-shop-tags pf-shop-tags-one" : "pf-shop-tags"} aria-label="Tags">
      {item.tracks.length === 0 ? (
        <li className="pf-shop-tag">General</li>
      ) : (
        shown.map((track) => (
          <li key={track} className="pf-shop-tag" data-track={trackSlug(track)}>
            {track}
          </li>
        ))
      )}
      {more > 0 ? <li className="pf-shop-tag pf-shop-tag-more">+{more}</li> : null}
    </ul>
  );
}

// The Ore price, the same everywhere (card, item page, wishlist): the Ore gem, the price after your level discount in the mono face
// and, when you have a discount, the price before it struck through. "Ore" is spoken. No box: the card or row around it is the frame.
export function OrePrice({ base, final, large = false }: Readonly<{ base: number; final: number; large?: boolean }>) {
  const discounted = final < base;
  return (
    <span className={large ? "pf-shop-chip pf-shop-chip-lg" : "pf-shop-chip"}>
      <Image className="pf-ore-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
      <span className="pf-shop-chip-text">
        {discounted ? (
          <>
            <s className="pf-shop-was">
              <span className="pf-sr">Was </span>
              {base.toLocaleString("en-GB")}
            </s>{" "}
            <span className="pf-sr">now </span>
          </>
        ) : null}
        <b className="pf-shop-amount">{final.toLocaleString("en-GB")}</b>
        <span className="pf-shop-currency"> Ore</span>
      </span>
    </span>
  );
}

const CARD_BLOCKS = 10;

// The card is one link to the item, with the wishlist control beside it (never inside the link) as clickable text, not a box. The
// control shows on every card, whether or not ordering is on.
export function ShopCard({ item, approved, saved, ore, sale = 0 }: Readonly<{ item: ShopItem; approved: TrackHours; saved: boolean; ore: number; sale?: number }>) {
  const price = priceFor(item, approved, sale);
  const lock = lockFor(item, approved);
  const { soldOut, left } = availabilityOf(item);
  return (
    <div className="pf-shop-card pf-paper" data-locked={lock || soldOut ? "true" : undefined}>
      <Link className="pf-shop-link" href={`/dashboard/shop/${item.id}`}>
        <div className="pf-shop-cover">
          <ShopPhoto item={item} />
          {item.limited || lock || soldOut ? (
            <span className="pf-shop-badges">
              {soldOut ? <Status status="sold-out" /> : item.limited ? <Status status="limited" /> : null}
              {lock ? <Status status="locked" /> : null}
            </span>
          ) : null}
        </div>
        <div className="pf-shop-body">
          <span className="pf-shop-kind">{item.personal ? `Only for you · ${item.kind}` : item.reviewerGrant ? `Reviewers only · ${item.kind}` : item.kind}</span>
          <h3 className="pf-shop-name">{item.name}</h3>
          {lock ? (
            <span className="pf-shop-need">
              Needs {lock.track} LV.{lock.level}
            </span>
          ) : null}
          <ShopTags item={item} />
          <span className="pf-shop-price-row">
            <OrePrice base={price.base} final={price.final} />
            {price.final < price.base ? <span className="pf-shop-off">−{formatDiscount(price.percent)}</span> : null}
          </span>
          <span className="pf-shop-meter" data-enough={ore >= price.final ? "true" : undefined} aria-hidden="true">
            {Array.from({ length: CARD_BLOCKS }, (_, index) => (
              <i key={index} data-on={index < Math.floor((ore / Math.max(1, price.final)) * CARD_BLOCKS) ? "true" : undefined} />
            ))}
          </span>
          <span className="pf-shop-foot">
            <span className="pf-shop-hours">{left !== null ? `${left} left · ` : null}{ore >= price.final ? "Enough Ore" : `${hoursOfWork(price.final - ore)} H to go`}</span>
            <span className="pf-shop-go" aria-hidden="true">
              &rarr;
            </span>
          </span>
        </div>
      </Link>
      <WishlistButton itemId={item.id} name={item.name} saved={saved} className="pf-shop-wish" quiet />
    </div>
  );
}
