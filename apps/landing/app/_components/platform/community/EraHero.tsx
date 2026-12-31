import type { CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { SideDots } from "@/components/brand/SideDots";
import { ERA_BONUS_PERCENT, eraProgress, formatEraNumber, type EraSummary } from "@/lib/platform/community";
import "../era-poster.css";

const CELLS = 28;

const within = (value: number) => Math.min(Math.max(value, 0), 1);
const percent = (share: number) => `${Math.round(share * 100)}%`;

// This Era shows the current Era only. What came before and what comes next are never named: the next Era is a surprise
// (owner, 5 December 2026). `yours` is the viewer's own part of the points: it takes the last filled cells in a second colour.
export function EraHero({ state, yours }: Readonly<{ state: EraSummary; yours: number }>) {
  const era = eraProgress(state);
  const ready = era.status === "ready";
  const pointsNow = Math.min(state.points, state.threshold);
  const perCell = CELLS / Math.max(1, state.threshold);
  const end = pointsNow * perCell;
  // Clamped to the points shown: with preview figures the total is made up and the viewer's figure is not.
  const start = (pointsNow - Math.min(yours, pointsNow)) * perCell;
  // One cell per share of the threshold; the cell being filled shows its own part.
  const cells = Array.from({ length: CELLS }, (_, index) => {
    const fill = within(end - index);
    const from = within(start - index);
    return { fill, from, mine: Math.max(fill - from, 0) };
  });

  return (
    <section className="cm-hero pf-paper pf-z-sheet" aria-labelledby="cm-era-title" data-status={era.status}>
      <SideDots className="cm-hero-dots" fade="end" />
      <div className="cm-hero-head">
        <div>
          <h2 id="cm-era-title" className="cm-hero-label pf-z-heading">
            This Era
          </h2>
          <p className="cm-hero-name pf-z-title">{era.current}</p>
        </div>
        <p className="cm-hero-status" data-ready={ready ? "true" : undefined}>
          {ready ? era.statusLabel : era.statusText}
        </p>
      </div>

      <p className="cm-hero-points">
        <span className="cm-hero-big pf-z-figure">{formatEraNumber(state.points)}</span>{" "}
        <span className="cm-hero-of pf-z-label">of {formatEraNumber(state.threshold)} Era Points, from everyone{state.targetProvisional ? ". Provisional target" : ""}</span>
      </p>
      <div className="cm-meter">
        <div
          className="cm-cells"
          role="progressbar"
          aria-label={`${era.current} Era Points toward the threshold`}
          aria-valuemin={0}
          aria-valuemax={state.threshold}
          aria-valuenow={pointsNow}
          aria-valuetext={`${era.pointsText}, ${era.percent}%`}
        >
          {cells.map((cell, index) => (
            <i key={index} className={cell.fill > 0 ? "cm-cell cm-cell-on" : "cm-cell"} style={{ "--cm-step": index, "--cm-fill": percent(cell.fill) } as CSSProperties} aria-hidden="true">
              {cell.mine > 0 ? <b className="cm-mine" style={{ left: percent(cell.from), width: percent(cell.mine) }} /> : null}
            </i>
          ))}
        </div>
        <span className="cm-sealed-mark" aria-hidden="true">?</span>
      </div>
      <div className="cm-hero-foot">
        {/* The key to the viewer's cells in the meter above. */}
        <div className="cm-hero-mine">
          <p className="cm-mine-key">
            {yours > 0 ? (
              <>
                <span className="cm-mine-swatch" aria-hidden="true" />
                <span>
                  <strong>{formatEraNumber(yours)}</strong> {yours === 1 ? "Era Point" : "Era Points"} from your approved hours
                </span>
              </>
            ) : (
              <span>No Era Points from your approved hours yet.</span>
            )}
          </p>
          <p className="cm-mine-bonus">Era projects will earn +{ERA_BONUS_PERCENT}% Ore when they are approved.</p>
        </div>
        <p className="cm-sealed">
          <span>{ready ? "Sealed until the owner advances the Era." : "Sealed. What comes next is a surprise."}</span>
          <Button variant="tag" href="/docs/eras">How Eras work</Button>
        </p>
      </div>
    </section>
  );
}
