import type { CSSProperties } from "react";
import type { WizardStep } from "@/lib/platform/wizard";
import "./wizard-rail.css";

const TICK = "M1 5h2v2h2V5h2V3h2V1h2v3H9v2H7v2H5v2H3V8H1z";
const STATE_WORD = { done: "done", current: "current step", todo: "not started" } as const;

// The five steps as one strip across the top of the frame (brief .ulpi/design/platform-plates.md): a finished step has a tick, the
// current one is filled with ink and a later one has a dashed number. A step opens only when every step before it is valid.
export function WizardRail({ steps, at, reachable, onOpen }: Readonly<{ steps: readonly WizardStep[]; at: number; reachable: number; onOpen: (index: number) => void }>) {
  return (
    <div className="pf-wiz-bar-wrap">
      <p className="pf-sr">
        Step {at + 1} of {steps.length}: {steps[at].label}
      </p>
      <ol className="pf-wiz-rail-steps" aria-label="Steps" style={{ "--n": steps.length } as CSSProperties}>
        {steps.map((item, index) => {
          const state = index < at ? "done" : index === at ? "current" : "todo";
          return (
            <li key={item.key}>
              <button
                type="button"
                className={state === "current" ? "pf-wiz-rail-step pf-ink" : "pf-wiz-rail-step"}
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                aria-label={`${item.label}, ${STATE_WORD[state]}`}
                disabled={index > reachable && index !== at}
                onClick={() => onOpen(index)}
              >
                <span className="pf-wiz-rail-mark" aria-hidden="true">
                  {state === "done" ? <svg viewBox="0 0 12 12" shapeRendering="crispEdges" focusable="false"><path d={TICK} /></svg> : index + 1}
                </span>
                <span className="pf-wiz-rail-name">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
