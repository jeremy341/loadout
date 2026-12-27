// Privacy rules for 13 to 18 year olds: the data export, the erasure request and the plan for what erasure removes. Pure: no
// database. Every function has a bun test (privacy.test.ts). The reads and writes are in privacy-data.ts.
//
// The request delay is configurable; the registered job owns execution and stays disabled until explicitly enabled.
// planErasure records which rows are removed, retained for accounting/moderation, and scrubbed before retention.
//
// API:
//   ERASURE_DELAY_DAYS 14 by default, configurable via LOADOUT_ERASURE_GRACE_DAYS (erasureGraceDays reads it; the Settings page shows it)
//   erasureJobEnabled(env) -> boolean                    the completion job runs only when LOADOUT_ERASURE_JOB_ENABLED is exactly "1"
//   EXPORT_FORMAT "loadout-export", EXPORT_VERSION 1
//   ERASURE_REMOVED_MODELS    user content and access rows removed when the request completes
//   ERASURE_KEPT_MODELS       rows retained for accounting, moderation, audit or program history
//   ERASURE_ANONYMIZED_MODELS retained rows whose identifying references or free text are scrubbed
//   erasureScheduledFor(now) -> Date
//   canRequestErasure(openStatuses) -> boolean           false when a request is already open
//   canCancelErasure(status) -> boolean                  only an open request can be cancelled
//   ERASURE_SLACK_ID_MODELS   bot export models keyed by Person.slackId (no foreign key)
//   planErasure(personId) -> { personId, removed, kept, anonymized, removedBySlackId, revokesKeys }
//   toExportJson(value) -> unknown                       Dates become ISO strings; undefined keys are dropped
//   exportEnvelope(parts, now) -> object                 the top of the export bundle
//   BUILDER_SHIP_FIELDS                                  the only review-payload fields a builder may see (a whitelist)
//   REVIEWER_ONLY_SHIP_FIELDS                            desk fields that must never reach a builder (the test checks they are not whitelisted)
//   redactShipForBuilder(ship) -> object                 drops every field that is not on the builder whitelist
//   builderReviewNotes(ship, viewerId) -> { reviewNote, reviewReason } | {}   a builder sees only their own ship's notes
export const ERASURE_DELAY_DAYS = 14;
export const EXPORT_FORMAT = "loadout-export";
export const EXPORT_VERSION = 1;

const DAY_MS = 86_400_000;

// Rows removed directly or as children of account-owned content. Media paths are removed before the transaction commits.
export const ERASURE_REMOVED_MODELS: readonly string[] = Object.freeze([
  "ApiKey",
  "Block",
  "EventRsvp",
  "Follow",
  "FormSubmission",
  "HackatimeLink",
  "HackatimeOAuthAttempt",
  "HackatimeProject",
  "HoursDay",
  "ShipHoursDay",
  "Impersonation",
  "Idea",
  "IdeaCollabApplication",
  "IdeaVote",
  "JournalEntry",
  "JournalMedia",
  "McpToken",
  "Notification",
  "NotificationPref",
  "PollVote",
  "Project",
  "ProjectBookmark",
  "ProjectCollaborator",
  "ProjectComment",
  "ProjectKudos",
  "ProjectExpedition",
  "Referral",
  "ReportViewer",
  "RateLimitHit",
  "FraudCheck",
  "RoleGrant",
  "Session",
  "ShopSave",
  "StaffSetting",
  "ToolbeltBlock",
  "ToolbeltUse",
  // Removed once Airtable confirms its row is gone, after the erasure commits (airtable-submit.ts).
  "AirtableSubmission",
]);

// Rows retained as pseudonymous history. The Person row is retained as a login-disabled tombstone so foreign keys in accounting
// records remain valid; its identifying fields are replaced by synthetic values.
export const ERASURE_KEPT_MODELS: readonly string[] = Object.freeze([
  "AgeException",
  "AuditEvent",
  // Applied MCP changes: the actor id, the action and the target id, like the audit history.
  "McpConfirmUse",
  "Ban",
  "BanProposal",
  "Event",
  "CustomOrder",
  "CustomOrderQuote",
  "CustomOrderAcceptance",
  "CustomOrderEvent",
  // A banned account's keyed identity hash, so the ban holds after erasure (erased-ban.ts).
  "ErasedBan",
  "ErasureRequest",
  "Fulfiller",
  "FulfillmentCommitment",
  "GuidelinesAck",
  "LedgerEntry",
  "ModAction",
  "News",
  "OrderStatusEvent",
  "Person",
  "Report",
  "ReviewPayout",
  "RequisitionUse",
  "SelfReviewException",
  "ShopOrder",
  "ShopOrderLine",
  "StatSnapshot",
  "Ticket",
  "TicketMessage",
  "Violation",
]);

export const ERASURE_ANONYMIZED_MODELS: readonly string[] = Object.freeze([
  "AgeException",
  "AuditEvent",
  "Ban",
  "BanProposal",
  "CustomOrder",
  "CustomOrderEvent",
  "CustomOrderQuote",
  "Event",
  "ErasureRequest",
  "Fulfiller",
  "GuidelinesAck",
  "LedgerEntry",
  "ModAction",
  "News",
  "OrderStatusEvent",
  "Person",
  "Report",
  "ReviewPayout",
  "RequisitionUse",
  "SelfReviewException",
  "ShopOrder",
  "StatSnapshot",
  "Ticket",
  "TicketMessage",
  "Violation",
]);

// Models exported as the person's Slack-keyed memory, kept outside the Person relation. The completion job deletes these by Slack id.
export const ERASURE_SLACK_ID_MODELS: readonly string[] = Object.freeze(["BotMemoryConsent", "BotMemoryFact", "BotStyleOptOut"]);

export function canRequestErasure(openStatuses: readonly string[]): boolean {
  return !openStatuses.includes("requested");
}

export function canCancelErasure(status: string | null | undefined): boolean {
  return status === "requested";
}

export type ErasurePlan = {
  personId: string;
  removed: readonly string[];
  kept: readonly string[];
  anonymized: readonly string[];
  removedBySlackId: readonly string[];
  revokesKeys: true;
};

export function planErasure(personId: string): ErasurePlan {
  return {
    personId,
    removed: ERASURE_REMOVED_MODELS,
    kept: ERASURE_KEPT_MODELS,
    anonymized: ERASURE_ANONYMIZED_MODELS,
    removedBySlackId: ERASURE_SLACK_ID_MODELS,
    revokesKeys: true,
  };
}

export function erasureJobEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_ERASURE_JOB_ENABLED === "1";
}

export function erasureGraceDays(env: Record<string, string | undefined> = process.env): number {
  const raw = env.LOADOUT_ERASURE_GRACE_DAYS?.trim();
  if (!raw || !/^\d+$/.test(raw)) return ERASURE_DELAY_DAYS;
  const days = Number(raw);
  return Number.isSafeInteger(days) && days > 0 ? days : ERASURE_DELAY_DAYS;
}

export function erasureScheduledFor(now: Date, graceDays = erasureGraceDays()): Date {
  const days = Number.isSafeInteger(graceDays) && graceDays > 0 ? graceDays : ERASURE_DELAY_DAYS;
  return new Date(now.getTime() + days * DAY_MS);
}

export function isErasureEligible(
  request: { status: string; requestedAt: Date; scheduledFor: Date },
  now: Date,
  graceDays = erasureGraceDays(),
): boolean {
  return request.status === "requested"
    && request.scheduledFor.getTime() <= now.getTime()
    && erasureScheduledFor(request.requestedAt, graceDays).getTime() <= now.getTime();
}

// JSON cannot hold a Date or a bigint, and an undefined value is silently dropped by JSON.stringify anyway. This makes the shape
// explicit before the bundle is sent.
export function toExportJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === "bigint") return Number(value);
  if (Array.isArray(value)) return value.map((item) => toExportJson(item));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;
      out[key] = toExportJson(item);
    }
    return out;
  }
  return value;
}

export function exportEnvelope(parts: Record<string, unknown>, now: Date): Record<string, unknown> {
  // The envelope fields are written last, so a part can never replace the format, version or time.
  return {
    ...(toExportJson(parts) as Record<string, unknown>),
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
  };
}

export function exportedFormSubmission(input: { formId: string; data: unknown; createdAt: Date }): {
  formKey: string;
  answers: Record<string, string>;
  status: "pending" | "accepted" | "rejected";
  submittedAt: Date;
} {
  const data = input.data && typeof input.data === "object" && !Array.isArray(input.data)
    ? input.data as Record<string, unknown>
    : {};
  const rawAnswers = data.answers && typeof data.answers === "object" && !Array.isArray(data.answers)
    ? data.answers as Record<string, unknown>
    : {};
  const answers = Object.fromEntries(
    Object.entries(rawAnswers).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
  const status = data.status === "accepted" || data.status === "rejected" ? data.status : "pending";
  return { formKey: input.formId, answers, status, submittedAt: input.createdAt };
}

// ---- Builder view of a review payload ----
// Reviewers see the whole desk payload (review-data.ts DeskShip). A builder sees their own ship's title and status, and the two
// notes a reviewer wrote for them (reviewNote, reviewReason). Everything else the desk reads is reviewer-only: claims, triage,
// holds, first-pass and proposed-ban notes, assignments, the decision facts, the owner's birthday, and any collaborator or
// invite lists. redactShipForBuilder is a whitelist, so a new desk field stays hidden until it is added here on purpose.
export const BUILDER_SHIP_FIELDS: readonly string[] = Object.freeze([
  "id",
  "seq",
  "title",
  "description",
  "track",
  "status",
  "repoUrl",
  "demoUrl",
  "isUpdate",
  "changeNote",
  "resubmitCount",
  "createdAt",
  "submittedAt",
  "firstShippedAt",
  "reshippedAt",
  "reviewNote",
  "reviewReason",
]);

export const REVIEWER_ONLY_SHIP_FIELDS: readonly string[] = Object.freeze([
  "owner",
  "journals",
  "claimedMinutes",
  "facts",
  "selfReviewExceptionIds",
  "approvedMinutes",
  "bannedAt",
  "firstPassBy",
  "firstPassAt",
  "firstPassNote",
  "firstPassAiMinutes",
  "firstPassMinutes",
  "triage",
  "triageBy",
  "triageNote",
  "triageAt",
  "heldAt",
  "heldBy",
  "holdReason",
  "assignedTo",
  "assignmentRemindedAt",
  "proposedBanBy",
  "proposedBanReason",
  "claimedBy",
  "claimedAt",
  "claimHeartbeatAt",
]);

export function redactShipForBuilder(ship: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ship).filter(([key]) => BUILDER_SHIP_FIELDS.includes(key)));
}

// A builder sees the reviewer's notes only on their own ship. Anyone else gets an empty object.
export function builderReviewNotes(
  ship: { ownerId?: string; owner?: { id: string }; reviewNote?: string | null; reviewReason?: string | null },
  viewerId: string,
): { reviewNote?: string | null; reviewReason?: string | null } {
  const ownerId = ship.ownerId ?? ship.owner?.id;
  if (!viewerId || ownerId !== viewerId) return {};
  return { reviewNote: ship.reviewNote ?? null, reviewReason: ship.reviewReason ?? null };
}
