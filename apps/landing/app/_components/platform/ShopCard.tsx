import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { StickerImage } from "@/app/_components/home/StickerImage";
import { Orbit } from "@/components/ui/Orbit";
import { Status } from "@/components/ui/Status";
import { availabilityOf, hoursOfWork, lockFor, priceFor, type ShopItem, type TrackHours } from "@/lib/platform/shop";
import { trackSlug } from "@/lib/platform/tracks";
import { WishlistButton } from "./ShopWishlist";
import "./shop.css";

// Product photos come in every shape. Each is drawn at the width that gives it the same area on a 4 by 3 tile, so a soldering iron, a
// phone and a printer read as one set; very wide or tall ones stop short of the tile's edges.
const TILE = 4 / 3;
function photoWidth({ width, height }: ShopItem): number {
  const ratio = width / height;
  return Math.round(100 * Math.min(0.86, Math.sqrt((0.42 * ratio) / TILE), (0.84 * ratio) / TILE));
}

// The product photo, or a pixel sprite for items that have none. The name sits beside it, so it is decoration.
export function ShopPhoto({ item, large = false }: Readonly<{ item: ShopItem; large?: boolean }>) {
  return (
    <div
      className={["pf-shop-photo", item.logo ? `pf-shop-logo pf-shop-logo-${item.logo}` : ""].filter(Boolean).join(" ")}
      style={{ "--shop-photo-w": `${photoWidth(item)}%`, "--shop-photo-max": `${item.width}px` } as CSSProperties}
    >
      {item.icon ? (
        <Image className="pf-shop-sprite" src={item.photo} alt="" width={item.width} height={item.height} unoptimized />
      ) : (
        <span className="pf-dots">
          <StickerImage className="pf-cut-out" src={item.photo} alt="" width={item.width} height={item.height} sizes={large ? "(min-width: 1024px) 600px, 90vw" : "(min-width: 700px) 260px, 50vw"} />
        </span>
      )}
    </div>
  );
}

// The photo on the one tile ground every item shares. Anything passed in sits over the photo.
export function ShopTile({ item, large = false, children }: Readonly<{ item: ShopItem; large?: boolean; children?: ReactNode }>) {
  return (
    <div className="pf-shop-cover" data-large={large || undefined}>
      {large ? <Orbit /> : null}
      <ShopPhoto item={item} large={large} />
      {children}
    </div>
  );
}

// What an item is, with a word in front when it is not for everyone.
export function kindLabel(item: ShopItem): string {
  if (item.personal) return `Only for you · ${item.kind}`;
  return item.reviewerGrant ? `Reviewers only · ${item.kind}` : item.kind;
}

// An item's tags: the tracks it relates to, each written in its track's ink, or General for everyone. Plain text, not badges.
export function ShopTags({ item }: Readonly<{ item: ShopItem }>) {
  return (
    <ul className="pf-shop-tags" aria-label="Tags">
      {item.tracks.length === 0 ? (
        <li className="pf-shop-tag">General</li>
      ) : (
        item.tracks.map((track) => (
          <li key={track} className="pf-shop-tag" data-track={trackSlug(track)}>
            {track}
          </li>
        ))
      )}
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

// The card is one link to the item, with the save star beside it (never inside the link). It answers one question: enough Ore, or how
// many hours to go. The thin bar along the photo shows only while there is something left to earn.
export function ShopCard({ item, approved, saved, ore, sale = 0 }: Readonly<{ item: ShopItem; approved: TrackHours; saved: boolean; ore: number; sale?: number }>) {
  const price = priceFor(item, approved, sale);
  const lock = lockFor(item, approved);
  const { soldOut, left } = availabilityOf(item);
  const enough = ore >= price.final;
  const short = !enough && !soldOut;
  return (
    <div className="pf-shop-card pf-plate pf-plate-open" data-locked={lock || soldOut ? "true" : undefined}>
      <Link className="pf-shop-link" href={`/dashboard/shop/${item.id}`}>
        <ShopTile item={item}>
          {lock || (item.limited && !soldOut) || left !== null ? (
            <span className="pf-shop-badges">
              {lock ? <span className="pf-shop-need">Needs {lock.track} LV.{lock.level}</span> : null}
              {item.limited && !soldOut ? <Status status="limited" /> : null}
              {left !== null ? <span className="pf-shop-need">{left} left</span> : null}
            </span>
          ) : null}
          {short ? (
            <span className="pf-shop-bar" aria-hidden="true">
              <i style={{ width: `${Math.floor((Math.max(0, ore) / price.final) * 100)}%` }} />
            </span>
          ) : null}
        </ShopTile>
        <div className="pf-shop-body">
          <h3 className="pf-shop-name">{item.name}</h3>
          <span className="pf-shop-kind">{kindLabel(item)}</span>
          <span className="pf-shop-foot">
            <OrePrice base={price.base} final={price.final} />{" "}
            <span className="pf-shop-hours" data-enough={enough && !soldOut ? "true" : undefined}>
              {soldOut ? "Sold out" : enough ? "Enough Ore" : `${hoursOfWork(price.final - ore)} h to go`}
            </span>
          </span>
        </div>
      </Link>
      <WishlistButton itemId={item.id} name={item.name} saved={saved} className="pf-shop-wish" quiet />
    </div>
  );
}
