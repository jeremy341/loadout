// The stage stepper of a project page (Stasis project page, section 2 of plans/proposals/platform-gap-analysis.md). Pure: no database.
// Five positions: Draft, Logging, Submitted, In review (a ship parked for its final checks and a second pass sit here too), then the outcome. The outcome shows Approved, Needs changes, Banned or
// Rejected, so a sent-back or rejected project has its own state and never falls back to the first step.
import { normalizeStatus } from "./profile";
import { parseStatus, STATUS } from "./project-status";

export type StageNodeState = "done" | "active" | "todo" | "changes" | "rejected";
export type StageStep = { label: string; state: StageNodeState };
export type StageView = { steps: StageStep[]; note: string; outcome: "approved" | "changes" | "rejected" | null };

const LEAD = ["Draft", "Logging", "Submitted", "In review"] as const;

// The note under the stepper is the status's own line (project-status.ts); only "rejected", which is not a project status, is written here.
const REJECTED_NOTE = "This ship was not approved. The reason will show here once reviews open on the platform.";

export function stageView(rawStatus: string): StageView {
  const status = normalizeStatus(rawStatus);
  const lead = (current: number): StageStep[] =>
    LEAD.map((label, index) => ({ label, state: index < current ? "done" : index === current ? "active" : "todo" }));
  const allDone = (): StageStep[] => LEAD.map((label) => ({ label, state: "done" as const }));

  if (status === "approved") {
    return { steps: [...allDone(), { label: "Approved", state: "done" }], note: STATUS.approved.line, outcome: "approved" };
  }
  if (status === "needs-changes") {
    return { steps: [...allDone(), { label: "Needs changes", state: "changes" }], note: STATUS["needs-changes"].line, outcome: "changes" };
  }
  if (status === "banned") {
    return { steps: [...allDone(), { label: "Banned", state: "rejected" }], note: STATUS.banned.line, outcome: "rejected" };
  }
  if (status === "rejected") {
    return { steps: [...allDone(), { label: "Rejected", state: "rejected" }], note: REJECTED_NOTE, outcome: "rejected" };
  }
  // An unknown status reads as a draft.
  const row = STATUS[parseStatus(status) ?? "draft"];
  return { steps: [...lead(row.step ?? 0), { label: "Approved", state: "todo" }], note: row.line, outcome: null };
}
