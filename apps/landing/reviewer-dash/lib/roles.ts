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
// - Moderator and fulfilment lead: see lib/reviewer/access.ts, where every role is described.

import {
  EDIT_SUBMISSION,
  FRAUD_REVIEW,
  FULFILLER,
  FULFILMENT_LEAD,
  FULL_QUEUE,
  HARDWARE_ONLY,
  HELPER,
  MODERATOR,
  NO_REVIEW,
  REVIEWER,
  SECOND_PASS,
  SOFTWARE_ONLY,
  STAFF_ROLES,
  idsFromEnv,
  reviewQueueScopeFor as scopeFor,
  type ReviewQueueScope,
  type ReviewerAccess,
} from "@/lib/reviewer/access";

// The role strings are defined once, in lib/reviewer/access.ts, and are the ones stored in RoleGrant. This file used to spell some of
// them differently ("review", "review_hardware_only", "review_software_only"); it now only re-exports them under the desk's old names,
// so every import path keeps working and nothing translates between two vocabularies.
export { EDIT_SUBMISSION, FRAUD_REVIEW, FULL_QUEUE, NO_REVIEW, SECOND_PASS };
export const REVIEW = REVIEWER;
export const REVIEW_HARDWARE_ONLY = HARDWARE_ONLY;
export const REVIEW_SOFTWARE_ONLY = SOFTWARE_ONLY;

// The values a reviewer's permissions array may hold (the staff roles that sit on a reviewer, without the desk roles of their own).
const DESK_ROLES: readonly string[] = [HELPER, FULFILLER, MODERATOR, FULFILMENT_LEAD];
export const REVIEWER_PERMISSIONS = STAFF_ROLES.filter((role) => !DESK_ROLES.includes(role));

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

// The flags come from ReviewerAccess, so a new role on the platform side reaches the dashboard without a second list here.
export interface AdminAccess extends Omit<ReviewerAccess, "personId"> {
  session: Session;
}

// Access is resolved in one place, lib/reviewer/access.ts resolvePersonAccess, from the Person id, email and RoleGrant rows.
// getAccess in lib/guard.ts calls it with the signed-in person and the in-memory team overlay; the superadmin and impersonation
// gates call it with the same database rows. There is no second resolver here: a revoked grant is revoked everywhere at once.
// The gate rules (Requirement, satisfies, describeRequirement) live there too, so the page guards and the platform agree.
export { describeRequirement, satisfies, type Requirement } from "@/lib/reviewer/access";
