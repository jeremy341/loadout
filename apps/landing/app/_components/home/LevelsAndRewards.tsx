import Link from "next/link";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// Levels and rewards in one section: the level rail (one marker per Field Requisition milestone), then the savings rules as plain
// rows in everyday words; the full rules live in the Pricing doc. Ore and Track XP are taught once, in How it works, so this section only holds the numbers. The rail and the rows sit on
// one paper sheet like the dashboard's Loadout sheet (.ulpi/design/homepage-sheet-levels.md); the Toolbelt section draws the same sheet.
const MILESTONES = ["LV.5", "LV.8", "LV.11", "LV.15", "LV.18", "LV.20"] as const;

const SAVINGS = [
  { term: "Your level", text: "The higher your level in a track, the cheaper its prizes: up to 20% off at LV.20." },
  { term: "Field Requisition", text: "A one-use ticket from the levels above: 10% off one prize that costs 400 Ore or more.", id: "requisitions" },
  { term: "Most you can save", text: "Up to 30% off with a Field Requisition. 40% needs a General Requisition, and none are issued yet." },
  { term: "At checkout", text: "You see the final price before you order." },
] as const;

export function LevelsAndRewards() {
  return (
    <>
      <div className="pit">
        <b>
          −300 M
        </b>
        <span>
          1. Sohle
          <br />
          Levels &amp; rewards
        </span>
      </div>
      <div className="sect" id="progression">
        <AsciiField html={ART["progression"]} side="right" top="50px" />
        <h2 className="h2">
          Levels
          and rewards
        </h2>
        <p className="lead">
          Approved hours level up your track, and your levels never reset. LV.20 takes about 275 hours in one track.
        </p>
        <div className="lv-sheet">
          <div className="lv-box">
            <div className="lad l6" role="group" aria-label="Field Requisition milestones">
              {MILESTONES.map((level) => (
                <div className="st" key={level}>
                  <span className="bd lv-slot" aria-hidden="true">
                    <svg className="ic" viewBox="0 0 32 32">
                      <use href="#i-requisition-i"></use>
                    </svg>
                  </span>
                  <strong className="cn">{level}</strong>
                  <span className="m dsc">Requisition</span>
                </div>
              ))}
            </div>
            <p className="lv-hint">
              Each level here gives you a Requisition, a one-use savings ticket.
            </p>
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
      </div>
    </>
  );
}
