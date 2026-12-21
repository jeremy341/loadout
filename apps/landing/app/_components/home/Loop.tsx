import type { CSSProperties } from "react";
import Link from "next/link";
import { COUPON_LEVELS } from "@/lib/platform/requisitions";
import { discountForHours, DISCOUNT_MAX, formatDiscount, hoursForLevel, LEVEL_CAP, shownDiscount } from "@/lib/platform/progress";
import { REQUISITION_MIN_ORE, REQUISITION_PERCENT } from "@/lib/platform/shop";
import { PixelSprite } from "../platform/PixelSprite";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";
import "../../levels.css";

// Levels (.ulpi/design/homepage-redesign.md): one paper card per milestone and one bar for the most you can save. The unit
// is the block: one block is 1% off, so the discount is seen growing from card to card. Every figure is read from the
// helpers the shop uses, so the picture cannot drift. The most you can save is the level discount at LV.20 plus one Field
// Requisition (the Pricing doc). A General Requisition is a separate, rarer kind that is not issued yet, so it is not
// promised here. The rules in full live in the Pricing doc.

// `total` blocks, of which `lit` are filled; the last filled one may be part filled. Blocks after `gold` are the ticket's.
function Blocks({ total, lit, gold = total }: Readonly<{ total: number; lit: number; gold?: number }>) {
  return Array.from({ length: total }, (_, i) => {
    const fill = Math.min(1, Math.max(0, lit - i));
    return <i key={i} className={i >= gold ? "zlv-tk" : undefined} style={fill > 0 ? ({ "--f": `${Math.round(fill * 100)}%` } as CSSProperties) : undefined} />;
  });
}

export function Loop() {
  const most = DISCOUNT_MAX + REQUISITION_PERCENT;
  return (
    <section className="zsec" id="loop" aria-labelledby="loop-title">
      <AsciiField html={ART["progression"]} side="right" top="70px" solid={{ shape: "star", cols: 40, rows: 19 }} />
      <h2 className="zh2" id="loop-title">Your track levels up</h2>
      <p className="zlead">Approved hours level up your track. A higher level makes prizes in that track cheaper, and levels never reset. These numbers are a draft.</p>
      <ol className="zlv-cards" aria-label="Milestone levels">
        {COUPON_LEVELS.map((level) => {
          const hours = hoursForLevel(level);
          const discount = discountForHours(hours);
          return (
            <li className={level === LEVEL_CAP ? "zsheet zlv-card zlv-max" : "zsheet zlv-card"} key={level}>
              <p className="zlv-lv"><span className="zlv-pre">LV.</span>{level}</p>
              <p className="zlv-hrs">{hours} h</p>
              <div className="zlv-blocks" aria-hidden="true">
                <Blocks total={DISCOUNT_MAX} lit={shownDiscount(discount)} />
              </div>
              <p className="zlv-off"><b>{formatDiscount(discount)}</b> off</p>
              <p className="zlv-stub"><PixelSprite name="ticket" />Earn a ticket</p>
            </li>
          );
        })}
      </ol>
      <div className="zsheet zlv-total" id="requisitions">
        <p className="zlv-most"><span>Up to</span> <b>{most}%</b> <span>off</span></p>
        <div className="zlv-stack">
          <div className="zlv-bar" style={{ "--most": most } as CSSProperties} aria-hidden="true">
            <Blocks total={most} lit={most} gold={DISCOUNT_MAX} />
          </div>
          <ul className="zlv-key">
            <li>{DISCOUNT_MAX}% from your level</li>
            <li className="zlv-gold">+{REQUISITION_PERCENT}% from one ticket</li>
          </ul>
        </div>
        <p className="zlv-note">A ticket is a Field Requisition: one use, on a prize of {REQUISITION_MIN_ORE} Ore or more in that track. Ordering isn&apos;t open yet.</p>
      </div>
      <div className="lnks">
        <Link href="/docs/pricing">Pricing, levels and Requisitions in full →</Link>
      </div>
    </section>
  );
}
