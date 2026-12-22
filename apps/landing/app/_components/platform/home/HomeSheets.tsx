import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import type { homeSummary } from "@/lib/platform/home-data";
import { LEDGER_HREF } from "@/lib/platform/nav";
import type { TrackProgress } from "@/lib/platform/progress";
import { trackSlug } from "@/lib/platform/tracks";
import { PixelSprite } from "../PixelSprite";
import { OrePrice, ShopPhoto } from "../ShopCard";
import { TrackIcon } from "../TrackIcon";

type Summary = Awaited<ReturnType<typeof homeSummary>>;

const METER_BLOCKS = 20;
const ore = (amount: number) => amount.toLocaleString("en-GB");

export function HomeOre({ confirmed, pending }: Readonly<{ confirmed: number; pending: number }>) {
  return (
    <Link className="pf-home-link pf-paper pf-boil" href={LEDGER_HREF}>
      <h2 className="pf-z-heading">Ore</h2>
      <span className="pf-home-balance">
        <Image className="pf-ore-icon pf-home-gem" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
        <span className="pf-z-figure">{ore(confirmed)}</span>{" "}
        <span>confirmed</span>
      </span>
      <span className="pf-z-label pf-home-foot">{ore(pending)} pending</span>
    </Link>
  );
}

// The first saved shop item and how far the confirmed Ore gets. With nothing saved, the way to the Shop.
export function HomeGoal({ goal }: Readonly<{ goal: Summary["goal"] }>) {
  if (!goal) {
    return (
      <Link className="pf-home-link pf-paper pf-boil" href="/dashboard/shop">
        <h2 className="pf-z-heading">Working towards</h2>
        <PixelSprite className="pf-home-crate pf-z-ornament" name="parcel" />
        <span>Nothing saved yet.</span>
        <span className="pf-home-go">
          Browse the Shop <span aria-hidden="true">&rarr;</span>
        </span>
      </Link>
    );
  }
  const { item, price, lock, percent, left } = goal;
  const filled = (percent / 100) * METER_BLOCKS;
  return (
    <Link className="pf-home-link pf-paper pf-boil" href={`/dashboard/shop/${item.id}`}>
      <h2 className="pf-z-heading">Working towards</h2>
      <span className="pf-home-goal">
        <ShopPhoto item={item} large />
        <span className="pf-home-goal-text">
          <span className="pf-home-item">{item.name}</span>
          <OrePrice base={price.base} final={price.final} />
          {lock ? <span>Needs {lock.track} LV.{lock.level}</span> : null}
        </span>
      </span>
      <span className="pf-home-meter" aria-hidden="true">
        {Array.from({ length: METER_BLOCKS }, (_, index) => (
          <i key={index} style={{ "--fill": `${Math.round(Math.min(1, Math.max(0, filled - index)) * 100)}%` } as CSSProperties} />
        ))}
      </span>
      <span>{left === 0 ? "You have enough confirmed Ore." : `${ore(left)} Ore to go`}</span>
      <span className="pf-z-label pf-home-foot">Provisional price. Ordering isn&apos;t open.</span>
    </Link>
  );
}

export function HomeTracks({ tracks }: Readonly<{ tracks: readonly TrackProgress[] }>) {
  return (
    <section aria-labelledby="pf-home-tracks-label">
      <h2 id="pf-home-tracks-label" className="pf-sr">Track levels</h2>
      <ul className="pf-home-tracks">
        {tracks.map((row) => (
          <li key={row.track}>
            <Link className="pf-home-track pf-paper pf-boil" data-track={trackSlug(row.track)} href={`/dashboard/tracks/${trackSlug(row.track)}`}>
              <TrackIcon track={row.track} large />
              <span className="pf-home-track-name">{row.track}</span>
              <span className="pf-z-figure">LV.{row.level}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
