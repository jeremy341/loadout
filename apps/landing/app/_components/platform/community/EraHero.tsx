import { COMMUNITY_ERAS, SAMPLE_ERA, eraProgress, formatEraNumber, type EraState } from "@/lib/platform/community";

export function EraHero({ state = SAMPLE_ERA }: Readonly<{ state?: EraState }>) {
  const era = eraProgress(state);
  const ready = era.status === "ready";
  const pips = Array.from({ length: state.minDays }, (_, index) => index < era.daysCapped);
  const pointsNow = Math.min(state.points, state.threshold);
  const daysWord = era.daysOpen === 1 ? "day" : "days";
  const stages = [
    {
      state: "earlier",
      tag: "Previous",
      name: era.previous ?? "No earlier Era",
      sub: era.previous && state.previousClosedPoints !== null ? `Closed with ${formatEraNumber(state.previousClosedPoints)} Era Points, kept` : "This is the first Era",
    },
    { state: "current", tag: "Current", name: era.current },
    { state: "later", tag: "Next", name: era.next ?? "No later Era" },
  ];

  return (
    <section className="cm-hero pf-paper pf-z-sheet" aria-labelledby="cm-era-title" data-status={era.status}>
      <h2 id="cm-era-title" className="cm-hero-label pf-z-heading">
        Community Era
      </h2>
      <p className="cm-hero-name pf-z-title">{era.current}</p>
      <p className="cm-hero-stage pf-z-label">
        Stage {era.stageNumber} of {era.stageCount}
      </p>

      <div className="cm-era-stats pf-z-stats">
        <div className="cm-hero-main pf-z-stat">
          <p className="cm-hero-points">
            <span className="cm-hero-big pf-z-figure">{formatEraNumber(state.points)}</span>{" "}
            <span className="cm-hero-of pf-z-label">
              of {formatEraNumber(state.threshold)} Era Points <span className="cm-hero-pct">{era.percent}%</span>
            </span>
          </p>
          <div
            className="cm-bar cm-bar-lg"
            role="progressbar"
            aria-label={`${era.current} Era Points toward the threshold`}
            aria-valuemin={0}
            aria-valuemax={state.threshold}
            aria-valuenow={pointsNow}
            aria-valuetext={`${era.pointsText}, ${era.percent}%`}
          >
            <span className="cm-bar-fill" style={{ width: `${era.percent}%` }} />
          </div>
          <p className="cm-hero-note pf-z-note">
            {era.remaining > 0 ? "" : "The threshold is met. "}
            One community total; nobody is ranked by it.
          </p>
        </div>

        <div className="cm-hero-rack pf-z-stat">
          <p className="cm-rack-label pf-z-label">Days open</p>
          <p className="cm-rack-value">
            <span className="pf-z-figure">{era.daysOpen}</span> <span className="pf-z-label">of {state.minDays} minimum</span>
          </p>
          <div
            className="cm-pips"
            role="progressbar"
            aria-label="Days this Era has been open"
            aria-valuemin={0}
            aria-valuemax={state.minDays}
            aria-valuenow={era.daysCapped}
            aria-valuetext={`${era.daysOpen} ${daysWord} open, minimum ${state.minDays}`}
          >
            {pips.map((on, index) => (
              <i key={index} className={on ? "cm-pip cm-pip-on" : "cm-pip"} aria-hidden="true" />
            ))}
          </div>
        </div>
      </div>

      <p className="cm-hero-status">
        <strong className="cm-state" data-ready={ready ? "true" : undefined}>{era.statusLabel}.</strong>{" "}
        {era.statusText}
      </p>

      <ol className="cm-stages" aria-label="Era sequence: previous, current and next">
        {stages.map((stage) => (
          <li key={stage.state} data-state={stage.state} aria-current={stage.state === "current" ? "step" : undefined}>
            <span className="cm-stages-tag pf-z-label">{stage.tag}</span>
            <span className="cm-stages-name">{stage.name}</span>
            {stage.sub ? <span className="cm-stages-sub">{stage.sub}</span> : null}
          </li>
        ))}
      </ol>
      <p className="cm-hero-seq pf-z-note">Example sequence: {COMMUNITY_ERAS.join(", ")}.</p>
    </section>
  );
}
