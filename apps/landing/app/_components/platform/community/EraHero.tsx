import Link from "next/link";
import type { CSSProperties } from "react";
import { ERA_RULES_HREF, eraProgress, formatEraNumber, type EraSummary } from "@/lib/platform/community";

const CELLS = 28;

// The one sheet on Community: the current Era, its points against the goal and the builder's own share. What came before and what
// comes next are never named: the next Era is a surprise (owner, 5 December 2026). `yours` is null when there is no live count to
// show, and `sample` marks example figures.
export function EraHero({ state, yours, sample }: Readonly<{ state: EraSummary; yours: number | null; sample: boolean }>) {
  const era = eraProgress(state);
  const ready = era.status === "ready";
  const pointsNow = Math.min(state.points, state.threshold);
  // One cell per share of the threshold; the cell being filled shows its own part.
  const cells = Array.from({ length: CELLS }, (_, index) => Math.min(Math.max((pointsNow / Math.max(1, state.threshold)) * CELLS - index, 0), 1));

  return (
    <section className="cm-hero pf-paper pf-z-sheet" aria-labelledby="cm-era-title" data-status={era.status}>
      <div className="cm-hero-head">
        <h2 id="cm-era-title" className="cm-hero-label pf-z-heading">
          This Era
        </h2>
        <p className="cm-hero-status" data-ready={ready ? "true" : undefined}>
          {ready ? era.statusLabel : era.statusText}
        </p>
      </div>
      <p className="cm-hero-name pf-z-title">{era.current}</p>
      {sample ? <p className="cm-hero-sample">Sample preview: these Era figures are examples, not live community data.</p> : null}

      <p className="cm-hero-points">
        <span className="cm-hero-big pf-z-figure">{formatEraNumber(state.points)}</span>{" "}
        <span className="cm-hero-of pf-z-label">of {formatEraNumber(state.threshold)} Era Points, from everyone{state.targetProvisional ? ". Provisional target" : ""}</span>
      </p>
      <div
        className="cm-cells"
        role="progressbar"
        aria-label={`${era.current} Era Points toward the threshold`}
        aria-valuemin={0}
        aria-valuemax={state.threshold}
        aria-valuenow={pointsNow}
        aria-valuetext={`${era.pointsText}, ${era.percent}%`}
      >
        {cells.map((fill, index) => (
          <i key={index} className={fill > 0 ? "cm-cell cm-cell-on" : "cm-cell"} style={{ "--cm-step": index, "--cm-fill": `${Math.round(fill * 100)}%` } as CSSProperties} aria-hidden="true" />
        ))}
      </div>

      <div className="cm-hero-foot">
        {yours === null ? null : (
          <p className="cm-hero-yours">
            Your approved hours added <strong>{formatEraNumber(yours)}</strong> {yours === 1 ? "Era Point" : "Era Points"}.
          </p>
        )}
        <Link href={ERA_RULES_HREF}>How Eras work</Link>
      </div>
    </section>
  );
}
