// The one model of "what status is a project in". A leaf module: it imports nothing, so every other file may read it.
// Project.status is a plain string column (prisma/schema.prisma), so the compiler cannot check a status list for us. This table is the
// check: STATUS is a Record over every status, so adding a status without filling its row is a type error, and project-status.test.ts
// fails when the schema's own status comment names a status that is missing here.
//
// A project passes: draft -> logging -> submitted -> in-review -> fraud-review -> second-pass -> approved, with needs-changes (sent
// back to the builder) and banned as the other ends. "fraud-review" is where a first-pass approval parks until its fraud score is in
// (review.ts PARKED_STATUS). To a builder it is still "in review".
//
// API:
//   PROJECT_STATUSES              every status, in the order a project moves
//   STATUS[status]                { label, phase, step, line }
//   canonicalStatus(raw)          lower case, "_" turned into "-" (the one canonicaliser)
//   parseStatus(raw)              -> the ProjectStatus for a stored string, or null when it is not one
//   statusesIn(phase)             -> the statuses in a phase, for filters and Prisma `in` lists
//   WAITING_STATUSES              sent in, no final verdict yet
//   NOT_SUBMITTABLE_STATUSES      with a reviewer, or decided: the builder has no submit to offer

export const PROJECT_STATUSES = [
  "draft",
  "logging",
  "submitted",
  "in-review",
  "fraud-review",
  "second-pass",
  "needs-changes",
  "approved",
  "banned",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

// open: the builder can still change it (draft, logging, sent back). waiting: sent in, no verdict yet. decided: approved or banned.
export type StatusPhase = "open" | "waiting" | "decided";

export type StatusRow = {
  label: string;
  phase: StatusPhase;
  // The position on the stage stepper (Draft, Logging, Submitted, In review). Null for a status that is an outcome, not a step.
  step: 0 | 1 | 2 | 3 | null;
  // The builder's one-line description of where the ship stands.
  line: string;
};

export const STATUS: Record<ProjectStatus, StatusRow> = {
  draft: { label: "Draft", phase: "open", step: 0, line: "Build the project, and write journal entries whenever you want to show progress. Ship once the checks pass." },
  logging: { label: "Logging", phase: "open", step: 1, line: "Keep building. Journal entries are optional devlogs of your progress." },
  submitted: { label: "Submitted", phase: "waiting", step: 2, line: "Your ship is in. A reviewer will pick it up." },
  "in-review": { label: "In review", phase: "waiting", step: 3, line: "A reviewer is looking at your ship." },
  "fraud-review": { label: "In review", phase: "waiting", step: 3, line: "Your ship passed its first review and is waiting for its final checks." },
  "second-pass": { label: "Second pass", phase: "waiting", step: 3, line: "Second pass: a reviewer is checking it." },
  "needs-changes": { label: "Needs changes", phase: "open", step: null, line: "A reviewer asked for changes. Your journal and track are open again. Update them, then ship again." },
  approved: { label: "Approved", phase: "decided", step: null, line: "Approved. Your Ore and Track XP are on their way." },
  banned: { label: "Banned", phase: "decided", step: null, line: "This project was banned. Ask support." },
};

// What a locked journal says. A rejection is a flag beside the status, so a rejected project is locked by whatever status the rejection
// found it in, and the status' own wording ("submitted", "in review") would be wrong for it.
export function journalLockedText(rejected: boolean): string {
  return rejected
    ? "This project was rejected, so its journal stays locked. You can ship it again from the Ship tab. The journal opens again if a reviewer asks for changes."
    : "This project is submitted, so its journal is locked. It opens again if a reviewer asks for changes.";
}

export function canonicalStatus(status: string): string {
  return status.trim().toLowerCase().replace(/_/g, "-");
}

export function parseStatus(raw: string): ProjectStatus | null {
  const status = canonicalStatus(raw);
  return (PROJECT_STATUSES as readonly string[]).includes(status) ? (status as ProjectStatus) : null;
}

export function statusesIn(phase: StatusPhase): ProjectStatus[] {
  return PROJECT_STATUSES.filter((status) => STATUS[status].phase === phase);
}

export function phaseOf(raw: string): StatusPhase | null {
  const status = parseStatus(raw);
  return status ? STATUS[status].phase : null;
}

// A project in one of these states has been sent in and has no final verdict. A draft or a sent-back project waits for the builder.
export const WAITING_STATUSES = statusesIn("waiting");

// Every status the ship page offers no submission for: already with a reviewer, approved or banned. A status nobody knows is not in the
// list, so it still offers one; the server refuses it (isLocked in ship.ts fails closed).
export const NOT_SUBMITTABLE_STATUSES: readonly string[] = [...statusesIn("waiting"), ...statusesIn("decided")];
