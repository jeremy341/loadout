"use client";

import { useActionState } from "react";
import { FIT_GATE_OUTCOMES } from "@/lib/platform/fit-gate";
import type { FormState } from "@/lib/platform/actions";
import { recordFitGateOutcome } from "../actions-review";
import { buttonClass, Callout, Card } from "../_ui/ui";

const IDLE: FormState = { status: "idle" };

export function FitGatePanel({ shipId, currentOutcome, canDecide }: Readonly<{ shipId: number; currentOutcome: string | null; canDecide: boolean }>) {
  // Only the stored value is shown. The action revalidates the page, so a save arrives as new props; another reviewer's shows on the next load.
  const shownOutcome = currentOutcome ?? "";
  const [state, action, pending] = useActionState(recordFitGateOutcome, IDLE);
  const selectedLabel = FIT_GATE_OUTCOMES.find((item) => item.value === shownOutcome)?.label ?? "No outcome recorded";

  return (
    <Card>
      <h2 className="hc-heading text-base">Stage 0: LOADOUT Fit Gate</h2>
      <p className="hc-caption mt-2">Review how this project fits the four tracks and record one outcome. This result is saved separately and does not change status or rewards.</p>
      <p className="mt-3"><span className="hc-label">Current outcome</span><span className="block">{selectedLabel}</span></p>
      {canDecide ? (
        <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="ship" value={shipId} />
          <div className="flex min-w-56 max-w-md flex-1 flex-col gap-1">
            <label className="hc-label" htmlFor={`fit-gate-${shipId}`}>Fit Gate outcome</label>
            <select key={shownOutcome} className="hc-input" id={`fit-gate-${shipId}`} name="outcome" defaultValue={shownOutcome} required disabled={pending}>
              <option value="" disabled>Choose an outcome</option>
              {FIT_GATE_OUTCOMES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <button type="submit" className={buttonClass("outline", "md")} disabled={pending}>
            {pending ? "Saving outcome" : "Save outcome"}
          </button>
          {state.status === "error" ? <Callout tone="danger" icon="important">{state.message}</Callout> : null}
          {state.status === "saved" ? <p role="status" aria-live="polite" className="hc-caption">{state.message}</p> : null}
        </form>
      ) : (
        <p className="hc-caption mt-3">You can read this result, but cannot record it with your current review access.</p>
      )}
    </Card>
  );
}
