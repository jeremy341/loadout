/* eslint-disable @next/next/no-img-element */
import { stageView, type StageNodeState } from "@/lib/platform/project-stage";
import { TRACK_SPRITES } from "./TrackIcon";

const SR_NOTE: Record<StageNodeState, string> = { done: ", done", active: ", current", todo: "", changes: ", current, needs changes", rejected: ", current, rejected" };

// The route: one mark per stage joined by a line, done stages ticked and filled in the track colour. The last mark is the outcome. A
// project sent back for changes or rejected has its own mark there instead of dropping back to the first step. The stage the project
// is on (or Approved) is the larger "here" mark, and it wears the track's pixel drawing when it has one.
export function StageProgress({ status, track = null }: Readonly<{ status: string; track?: string | null }>) {
  const view = stageView(status);
  const sprite = track ? TRACK_SPRITES[track.toLowerCase()] : undefined;
  return (
    <section className="pf-stage" aria-labelledby="stage-heading" data-outcome={view.outcome ?? undefined}>
      <h2 id="stage-heading" className="pf-sr">Project stage</h2>
      <ol className="pf-stage-steps">
        {view.steps.map((step, index) => {
          const current = step.state === "active" || step.state === "changes" || step.state === "rejected";
          const here = current || (view.outcome === "approved" && index === view.steps.length - 1);
          const worn = here && sprite && (step.state === "active" || step.state === "done");
          return (
            <li className="pf-stage-step" data-state={step.state} data-here={here ? "true" : undefined} aria-current={current ? "step" : undefined} key={step.label}>
              <span className="pf-stage-node" aria-hidden="true">
                {worn ? (
                  <img className="pf-stage-sprite pf-z-icon" src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} />
                ) : step.state === "done" ? (
                  <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" focusable="false">
                    <path d="M1 6h2v2h2v2H3V8H1zM5 8h2V6h2V4h2v2H9v2H7v2H5z" />
                  </svg>
                ) : step.state === "todo" || step.state === "active" ? (
                  index + 1
                ) : step.state === "changes" ? (
                  "!"
                ) : (
                  "X"
                )}
              </span>
              <span className="pf-stage-label">
                {step.label}
                {SR_NOTE[step.state] ? <span className="pf-sr">{SR_NOTE[step.state]}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="pf-stage-note">{view.note}</p>
    </section>
  );
}
