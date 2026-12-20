import { currentFirstPassAt } from "@/reviewer-dash/lib/reviewCycleDisplay";

type StepState = "done" | "current" | "upcoming";

// A step is a shape as well as a word: a filled disc once done, a half disc while it is the current step, a ring while it is still
// ahead. The shapes come from the shared hc-dot states, so the pipeline reads without its colours too.
const DOT_STATE: Record<StepState, "done" | "partial" | "active"> = {
  done: "done",
  current: "partial",
  upcoming: "active",
};

function Step({ label, state }: { label: string; state: StepState }) {
  return (
    <div className="flex items-center gap-1.5" aria-current={state === "current" ? "step" : undefined}>
      <span className={`hc-dot shrink-0 ${state === "upcoming" ? "" : "text-[var(--text)]"}`} data-state={DOT_STATE[state]} aria-hidden="true" />
      <span className={`text-xs ${state === "upcoming" ? "hc-muted" : "font-bold"}`}>{label}</span>
    </div>
  );
}

// Where a ship is on its way to a verdict. Each step is a word as well as a dot, and the current one is marked for screen readers.
export function ReviewPipelineSteps({
  shippedAt,
  firstPassAt,
  status,
}: {
  shippedAt: string | null;
  firstPassAt: string | null;
  status: string;
}) {
  const firstPassThisCycle = currentFirstPassAt(status, firstPassAt);
  const approved = status === "approved";
  const secondPass: StepState = approved ? "done" : status === "second_review" ? "current" : "upcoming";

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <Step label="Submitted" state={shippedAt ? "done" : "upcoming"} />
      <Step label="First pass" state={firstPassThisCycle ? "done" : shippedAt ? "current" : "upcoming"} />
      <Step label="Second pass" state={secondPass} />
      <Step label="Approved" state={approved ? "done" : "upcoming"} />
    </div>
  );
}
