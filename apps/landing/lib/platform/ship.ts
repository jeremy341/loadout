// Ship state rules. Pure: no database, no clock. projects.ts and journal.ts import it, so it imports only the status model
// (project-status.ts, a leaf). Statuses (Pixl's): draft, logging, submitted, in-review,
// fraud-review, second-pass, needs-changes, approved, banned. The list lives in project-status.ts. A hold is a flag (Project.heldAt), not a status. This file covers the builder's moves only; the reviewer's
// moves are listed as reserved and belong to the review desk batch.
//
// API:
//   SHIP_STATUSES                    the status names (PROJECT_STATUSES)
//   canonicalStatus(status)          lower case, "_" turned into "-"
//   OPEN_STATUSES                    the three states a project can change in (for query filters)
//   isLocked(status)                 true when the track, links, description and journal are frozen (fail closed: unknown is locked)
//   nextStatuses(status, actor)      -> the statuses the actor may move the project to
//   builderMove(status, to)          -> "submit" | "resubmit" | "unsubmit" | "update" | null, the builder move that makes this change
//   canUnsubmit(status)              true only while plain submitted
//   HELD_MESSAGE                     what a builder reads on a held project, which they can't take back or delete
//   RESERVED_REVIEWER_MOVES          the moves the review batch will own

import { canonicalStatus, PROJECT_STATUSES, statusesIn, type ProjectStatus } from "./project-status";

export const SHIP_STATUSES = PROJECT_STATUSES;
export type ShipStatus = ProjectStatus;
export type ShipActor = "builder" | "reviewer";
export type BuilderMove = "submit" | "resubmit" | "unsubmit" | "update";

export { canonicalStatus };

// The states where the project can still change. Everything else is frozen, including a status nobody knows (fail closed).
export const OPEN_STATUSES = statusesIn("open");
const OPEN: readonly string[] = OPEN_STATUSES;

export function isLocked(status: string): boolean {
  return !OPEN.includes(canonicalStatus(status));
}

// Moves the review desk will own in the next batch. Listed here so the builder side never grows them by accident.
export const RESERVED_REVIEWER_MOVES: readonly { from: ShipStatus; to: ShipStatus }[] = [
  { from: "submitted", to: "in-review" },
  { from: "in-review", to: "second-pass" },
  { from: "in-review", to: "needs-changes" },
  { from: "in-review", to: "approved" },
  { from: "in-review", to: "banned" },
  { from: "second-pass", to: "approved" },
  { from: "second-pass", to: "needs-changes" },
  { from: "second-pass", to: "banned" },
];

// The builder may send a draft or a logging project, and a sent-back one, to submitted. A plain submitted project can be taken
// back (unsubmit, listed here as the move to draft; a resubmission returns to needs-changes) because nobody has picked it up. An approved project reopens as a draft for an update ship. Nothing else.
// The reviewer's moves are not granted here: nextStatuses(status, "reviewer") is empty until the review batch fills it in.
export function nextStatuses(status: string, actor: ShipActor): ShipStatus[] {
  if (actor === "reviewer") return [];
  switch (canonicalStatus(status)) {
    case "draft":
    case "logging":
    case "needs-changes":
      return ["submitted"];
    case "submitted":
      return ["draft"];
    case "approved":
      return ["draft"];
    default:
      return [];
  }
}

export function builderMove(from: string, to: string): BuilderMove | null {
  const current = canonicalStatus(from);
  if (!nextStatuses(current, "builder").includes(to as ShipStatus)) return null;
  if (to === "submitted") return current === "needs-changes" ? "resubmit" : "submit";
  if (current === "submitted") return "unsubmit";
  if (current === "approved") return "update";
  return null;
}

export function canUnsubmit(status: string): boolean {
  return canonicalStatus(status) === "submitted";
}

// A hold (Project.heldAt) keeps the ship where it is (owner decision, 24 Dec 2026). The builder is not told who holds it or why.
export const HELD_MESSAGE = "This project is on hold while something is checked, so you can't take it back or delete it.";

// Plain words for a status, used by the stage text and the locked messages.
export function lockedReason(status: string): string | null {
  switch (canonicalStatus(status)) {
    case "submitted":
      return "This project is submitted, so it can't change. Take it back to edit it, or wait for a reviewer.";
    case "in-review":
    case "fraud-review":
    case "second-pass":
      return "A reviewer is looking at this project, so it can't change right now.";
    case "approved":
      return "This project is approved. Request an update to change it.";
    case "banned":
      return "This project was banned. Ask support.";
    default:
      return isLocked(status) ? "This project can't change right now." : null;
  }
}
