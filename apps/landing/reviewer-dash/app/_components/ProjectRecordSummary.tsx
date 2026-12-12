import type { ProjectRow } from "../../lib/db";
import { FIT_GATE_OUTCOMES, parseFitGateOutcome } from "@/lib/platform/fit-gate";
import { Card, formatDateTime } from "../_ui/ui";

const AI_USE_LABELS: Record<string, string> = {
  "no-ai": "No AI",
  "research-explanation": "Research / explanation",
  debugging: "Debugging",
  autocomplete: "Autocomplete",
  "code-generation": "Code generation",
  "asset-generation": "Asset generation",
  other: "Other",
};

function value(text: string | null | undefined): string {
  return text?.trim() || "Not supplied";
}

export function ProjectRecordSummary({ project, showFitGateOutcome = true }: Readonly<{ project: ProjectRow; showFitGateOutcome?: boolean }>) {
  const categories = (project.ai_use_categories ?? []).map((category) => AI_USE_LABELS[category] ?? category);
  const hasAiDetails = (project.ai_estimated_percent !== null && project.ai_estimated_percent !== undefined) || Boolean(project.ai_generated_description?.trim());
  const aiUse = categories.length > 0 ? categories.join(", ") : hasAiDetails ? "No categories selected" : "No declaration supplied";
  const outcome = parseFitGateOutcome(project.fit_gate_outcome);
  const outcomeLabel = outcome ? FIT_GATE_OUTCOMES.find((item) => item.value === outcome)?.label : null;

  return (
    <Card>
      <h2 className="hc-heading text-base">Project record</h2>
      <dl className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <dt className="hc-label">Capability Statement</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words">{value(project.capability_statement)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="hc-label">Open-source licence</dt>
          <dd className="mt-1 break-words">{value(project.open_source_license)}</dd>
        </div>
        <div>
          <dt className="hc-label">Research Mode</dt>
          <dd className="mt-1">{project.research_mode ? "Marked" : "Not marked"}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="hc-label">AI use</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words">{aiUse}</dd>
          {project.ai_estimated_percent !== null && project.ai_estimated_percent !== undefined ? (
            <p className="hc-caption mt-1">{project.ai_estimated_percent}% estimated AI-generated implementation</p>
          ) : null}
          {project.ai_generated_description?.trim() ? <p className="mt-1 whitespace-pre-wrap break-words">{project.ai_generated_description}</p> : null}
        </div>
        {showFitGateOutcome ? (
          <div className="min-w-0 sm:col-span-2">
            <dt className="hc-label">LOADOUT Fit Gate</dt>
            <dd className="mt-1">{outcomeLabel ?? "No outcome recorded"}</dd>
            {project.fit_gate_at ? <p className="hc-caption mt-1">Recorded {formatDateTime(project.fit_gate_at)}</p> : null}
          </div>
        ) : null}
      </dl>
    </Card>
  );
}
