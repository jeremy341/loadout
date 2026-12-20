import Image from "next/image";
import type { CSSProperties } from "react";
import { shopItemById, type ShopItem } from "@/lib/platform/shop";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";
import { PrizeCarousel } from "./PrizeCarousel";

// Planned prizes (.ulpi/design/prize-record.md, homepage-redesign.md): one example per planned category, cut out like zine
// stickers on one sheet. The examples are ideas, not a catalog, and none can be ordered yet. Photos are from Pixl (MIT,
// permission recorded in docs/source-audit/ATTRIBUTION.md). Names and prices come from the shop catalog, so the list cannot
// drift from it, and the hours are the price at 10 Ore an hour, rounded.
const PRIZES = [
  { category: "Embedded boards", id: "esp32-starter-kit", photo: "esp32", width: 500, height: 484 },
  { category: "Bench and lab", id: "soldering-iron-kit", photo: "soldering-iron", width: 508, height: 525 },
  { category: "Single-board computers", id: "raspberry-pi-5", photo: "rpi", width: 800, height: 592 },
  { category: "Domains", id: "domain", photo: "domain-grant", width: 800, height: 800 },
  { category: "Fabrication", id: "bambu-a1-mini", photo: "a1-mini", width: 666, height: 800 },
  { category: "Developer hardware", id: "framework-16", photo: "framework-16", width: 548, height: 560 },
] as const;

// The ids above are checked against the catalog by shop.test.ts.
const catalog = (id: string) => shopItemById(id) as ShopItem;

export function PlannedPrizes() {
  return (
    <section className="zsec" id="shop" aria-labelledby="shop-title">
      <AsciiField html={ART["rewards"]} side="left" top="70px" solid={{ shape: "gift", cols: 36, rows: 18 }} />
      <AsciiField html={ART["eras"]} side="right" top="90px" solid={{ shape: "globe", cols: 48, rows: 23 }} />
      <h2 className="zh2" id="shop-title">Prizes</h2>
      <PrizeCarousel label="Example prizes">
        {PRIZES.map(({ category, id, photo, width, height }) => {
          const { name, baseOre, limited } = catalog(id);
          return (
            <li className="zsheet zprize" key={category}>
              <div className="zprize-photo" style={{ "--mask": `url(/loadout/prizes/${photo}.webp)` } as CSSProperties}>
                <Image className="zsticker" src={`/loadout/prizes/${photo}.webp`} alt="" width={width} height={height} sizes="160px" />
              </div>
              <div className="zprize-body">
                <span className="zprize-kind">
                  {category}
                  {limited ? <span className="zprize-limited">Limited</span> : null}
                </span>
                <span className="zprize-name">{name}</span>
                <span className="zprize-price">
                  <b>{baseOre.toLocaleString("en-US")} Ore</b>{" "}
                  <span className="zprize-hours">about {Math.round(baseOre / 10).toLocaleString("en-US")} h</span>
                </span>
              </div>
            </li>
          );
        })}
      </PrizeCarousel>
      <p className="znote">Examples of what Ore could buy. Prices and discounts are working numbers until the shop opens.</p>
    </section>
  );
}
