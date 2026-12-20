import Link from "next/link";
import { COUPON_LEVELS } from "@/lib/platform/requisitions";
import { DISCOUNT_MAX, hoursForLevel, LEVEL_CAP } from "@/lib/platform/progress";
import { REQUISITION_MIN_ORE, REQUISITION_PERCENT } from "@/lib/platform/shop";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// Levels (.ulpi/design/homepage-redesign.md): the main-branch Levels and rewards section's content, on the zine's paper sheet.
// A level rail with one marker per Field Requisition milestone, then "What you save" in plain rows. The milestones, the
// percentages and the 400 Ore minimum are read from the data helpers the shop uses, so the copy cannot drift from them. The
// most you can save is the level discount at LV.20 plus one Field Requisition (the Pricing doc); a General Requisition is a
// separate, rarer kind that is not issued yet, so it is not promised here. The rules in full live in the Pricing doc.
const SAVINGS = [
  { term: "Your level", text: `The higher your level in a track, the cheaper its prizes: up to ${DISCOUNT_MAX}% off at LV.20.` },
  { term: "Field Requisition", text: `A one-use ticket from the levels above: ${REQUISITION_PERCENT}% off one prize that costs ${REQUISITION_MIN_ORE} Ore or more.`, id: "requisitions" },
  { term: "Most you can save", text: `Up to ${DISCOUNT_MAX + REQUISITION_PERCENT}% off with a Field Requisition. General Requisitions, a rarer kind, aren't issued yet.` },
  { term: "Before you order", text: "You see the final price before you confirm. Ordering isn't open yet." },
] as const;

export function Loop() {
  return (
    <section className="zsec" id="loop" aria-labelledby="loop-title">
      <AsciiField html={ART["progression"]} side="right" top="70px" />
      <h2 className="zh2" id="loop-title">Your track levels up</h2>
      <p className="zlead">Approved hours level up your track, and your levels never reset. LV.20 takes about {hoursForLevel(LEVEL_CAP)} hours in one track.</p>
      <div className="zsheet lv-sheet">
        <div className="lv-box">
          <div className="lad l6" role="group" aria-label="Field Requisition milestones">
            {COUPON_LEVELS.map((level) => (
              <div className="st" key={level}>
                <span className="bd lv-slot" aria-hidden="true">
                  <svg className="ic" viewBox="0 0 32 32">
                    <use href="#i-requisition-i"></use>
                  </svg>
                </span>
                <strong className="cn">LV.{level}</strong>
                <span className="m dsc">Requisition</span>
              </div>
            ))}
          </div>
          <p className="lv-hint">Reach each level in a track to earn that track&apos;s Requisition, a one-use savings ticket.</p>
        </div>
        <div className="lv-box">
          <h3 className="lv-heading">What you save</h3>
          <dl className="facts">
            {SAVINGS.map((row) => (
              <div key={row.term} id={"id" in row ? row.id : undefined}>
                <dt>{row.term}</dt>
                <dd>{row.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="lnks">
        <Link href="/docs/pricing">Pricing, levels and Requisitions in full →</Link>
      </div>
    </section>
  );
}
