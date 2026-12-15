// Who may do what on the internal dashboard. Pure functions only (no Next,
// no DB) so the role rules are unit-testable; lib/guard.ts feeds them the
// session, the env and the table lookups.
//
// Five roles, nothing else:
// - Owner:     ADMIN_SLACK_IDS env only. Everything, incl. managing staff.
//              There is no table that grants it, so nothing written to the
//              database (by a dashboard bug or a stolen DATABASE_URL) can
//              mint an owner.
// - Reviewer:  a "reviewer" role grant. It may also carry the
//              review markers below and nothing else.
// - Fraud reviewer: a "fraud_review" grant and no "reviewer".
//              Sees the Fraud reviews tab and nothing else - no queue, no
//              verdicts. Final reviewers and owners see that tab anyway.
// - Helper:    a "helper" grant (tickets).
// - Fulfiller: a "fulfiller" grant (shop-order queue).

import {
  AI_DRAFT,
  EDIT_SUBMISSION,
  FRAUD_REVIEW,
  FULFILLER,
  FULL_QUEUE,
  HARDWARE_ONLY,
  HELPER,
  NO_REVIEW,
  REVIEWER,
  SECOND_PASS,
  SOFTWARE_ONLY,
  STAFF_ROLES,
  idsFromEnv,
  reviewQueueScopeFor as scopeFor,
  type ReviewQueueScope,
} from "@/lib/reviewer/access";

// The role strings are defined once, in lib/reviewer/access.ts, and are the ones stored in RoleGrant. This file used to spell some of
// them differently ("review", "review_hardware_only", "review_software_only"); it now only re-exports them under the desk's old names,
// so every import path keeps working and nothing translates between two vocabularies.
export { AI_DRAFT, EDIT_SUBMISSION, FRAUD_REVIEW, FULL_QUEUE, NO_REVIEW, SECOND_PASS };
export const REVIEW = REVIEWER;
export const REVIEW_HARDWARE_ONLY = HARDWARE_ONLY;
export const REVIEW_SOFTWARE_ONLY = SOFTWARE_ONLY;

// The values a reviewer's permissions array may hold (the staff roles that sit on a reviewer, without helper and fulfiller).
export const REVIEWER_PERMISSIONS = STAFF_ROLES.filter((role) => role !== HELPER && role !== FULFILLER);

export type { ReviewQueueScope };

export function reviewQueueScopeFor(permissions?: readonly string[]): ReviewQueueScope {
  return scopeFor(permissions ?? []);
}

export function reviewerPermsOnly(permissions: string[] | null | undefined): string[] {
  const allowed = REVIEWER_PERMISSIONS as readonly string[];
  return [...new Set((permissions ?? []).filter((p) => allowed.includes(p)))];
}

export { idsFromEnv };

export interface Session {
  // Display/fixture id only. Never used for an access decision.
  slackId: string;
  // Stable Person id: the key for roles, claims, holds and self-review.
  personId: string;
  name: string;
}

export interface AdminAccess {
  session: Session;
  isOwner: boolean;
  isReviewer: boolean;
  isHelper: boolean;
  isFulfiller: boolean;
  canSecondPass: boolean;
  canEditSubmission: boolean;
  canFraudReview: boolean;
  canAiDraft: boolean;
  canOpenFullQueue: boolean;
  reviewQueues: ReviewQueueScope;
}

// Access is resolved in one place, lib/reviewer/access.ts resolvePersonAccess, from the Person id, email and RoleGrant rows.
// getAccess in lib/guard.ts calls it with the signed-in person and the in-memory team overlay; the superadmin and impersonation
// gates call it with the same database rows. There is no second resolver here: a revoked grant is revoked everywhere at once.

// What a page, action or API route needs. "staff" = any role at all.
export type Requirement =
  | "owner"
  | "reviewer"
  | "helper"
  | "fulfiller"
  | "staff"
  | { review: "second_pass" }
  | { review: "edit_submission" }
  | { review: "fraud" }
  | { review: "ai_draft" };

// Owners pass every gate ("everything" per the spec). NO_REVIEW on an owner
// only takes them out of review-queue listings; finer checks inside an action
// (e.g. canSecondPass in reviewProject) still apply.
export function satisfies(access: AdminAccess, req: Requirement): boolean {
  if (req === "staff" || access.isOwner) return true;
  if (req === "owner") return false;
  if (req === "reviewer") return access.isReviewer;
  if (req === "helper") return access.isHelper;
  if (req === "fulfiller") return access.isFulfiller;
  if (req.review === "second_pass") return access.canSecondPass;
  if (req.review === "fraud") return access.canFraudReview;
  if (req.review === "ai_draft") return access.canAiDraft;
  return access.canEditSubmission;
}

export function describeRequirement(req: Requirement): string {
  if (typeof req === "string") return req;
  if (req.review === "second_pass") return "final reviewer";
  if (req.review === "fraud") return "fraud reviewer";
  if (req.review === "ai_draft") return "AI draft";
  return "edit submission";
}
