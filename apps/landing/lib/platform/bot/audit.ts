// Pure rules for the Slack bot's audit route (POST /api/internal/bot/audit). No database; every function has a bun test (audit.test.ts).
// The write is in audit-data.ts. The rows go to the AuditEvent table, which the session-cleanup job purges after AUDIT_RETENTION_DAYS.
//
// API:
//   BOT_AUDIT_ACTIONS = ["helper_added", "helper_removed", "bot_message_deleted", "fact_added", "fact_removed", "training_started", "training_stopped", "memory_lookup", "memory_purged", "summaries_deleted"], BotAuditAction
//   BOT_AUDIT_ACTORS = ["staff", "system"], BOT_AUDIT_RESULTS = ["ok", "denied", "error"]
//   BOT_AUDIT_REASON_MAX = 200
//   parseBotAudit(body) -> Check<BotAuditInput>   strict: unknown fields, bad ids, bad enums and long reasons are refused
//   auditRowOf(input) -> AuditInput               action "bot.audit.<action>", actor "slack:<id>", result and actor kind in `after`
//                                                 the row never holds message text
import { auditReason, type AuditInput } from "../audit";
import { checkEnum, checkFields, checkOptionalText, checkSlackId, type Check } from "./auth";
import { checkHelperId } from "./helpers";

// training_started and training_stopped are the style-training start and stop, and their refused attempts (W2.4). No notes or message text.
// memory_lookup is an admin lookup of one person's memory that was refused or failed (a successful lookup is the platform's own view row).
// memory_purged is an admin purge of one person's facts, and a refused or failed one. The reason is the admin's stated reason, never a fact.
// summaries_deleted is a refused or failed delete of a channel summary by the bot (W2.6). A successful delete is audited by the platform's
// own route, so the bot sends only the refusals and failures. No summary text and no channel name is in the row.
export const BOT_AUDIT_ACTIONS = ["helper_added", "helper_removed", "bot_message_deleted", "fact_added", "fact_removed", "training_started", "training_stopped", "memory_lookup", "memory_purged", "summaries_deleted"] as const;
export type BotAuditAction = (typeof BOT_AUDIT_ACTIONS)[number];
export const BOT_AUDIT_ACTORS = ["staff", "system"] as const;
export const BOT_AUDIT_RESULTS = ["ok", "denied", "error"] as const;
export const BOT_AUDIT_REASON_MAX = 200;
const BOT_AUDIT_FIELDS = ["actorSlackId", "actorKind", "action", "targetSlackId", "result", "reason"];
const HELPER_ACTIONS: readonly BotAuditAction[] = ["helper_added", "helper_removed"];

export type BotAuditInput = {
  actorSlackId: string;
  actorKind: (typeof BOT_AUDIT_ACTORS)[number];
  action: BotAuditAction;
  targetSlackId: string | null;
  result: (typeof BOT_AUDIT_RESULTS)[number];
  reason: string | null;
};

// The target is optional for every action. When it is given, a helper change names a person (U or W), and anything else a Slack id.
function parseTarget(raw: unknown, action: BotAuditAction): Check<string | null> {
  if (raw === undefined) return { ok: true, value: null };
  if (!HELPER_ACTIONS.includes(action)) return checkSlackId(raw, "targetSlackId");
  const helper = checkHelperId(raw);
  return helper.ok ? helper : { ok: false, message: "targetSlackId must be a person's Slack id" };
}

export function parseBotAudit(body: unknown): Check<BotAuditInput> {
  const fields = checkFields(body, BOT_AUDIT_FIELDS);
  if (!fields.ok) return fields;
  const v = fields.value;
  const actor = checkSlackId(v.actorSlackId, "actorSlackId");
  if (!actor.ok) return actor;
  const actorKind = checkEnum(v.actorKind, "actorKind", BOT_AUDIT_ACTORS);
  if (!actorKind.ok) return actorKind;
  const action = checkEnum(v.action, "action", BOT_AUDIT_ACTIONS);
  if (!action.ok) return action;
  const target = parseTarget(v.targetSlackId, action.value);
  if (!target.ok) return target;
  const result = checkEnum(v.result, "result", BOT_AUDIT_RESULTS);
  if (!result.ok) return result;
  const reason = checkOptionalText(v.reason, "reason", BOT_AUDIT_REASON_MAX);
  if (!reason.ok) return reason;
  return {
    ok: true,
    value: {
      actorSlackId: actor.value,
      actorKind: actorKind.value,
      action: action.value,
      targetSlackId: target.value,
      result: result.value,
      reason: reason.value ?? null,
    },
  };
}

// The AuditEvent row. The target type is always a Slack user, and an absent target is the fixed placeholder "none".
export function auditRowOf(input: BotAuditInput): AuditInput {
  return {
    actorId: `slack:${input.actorSlackId}`,
    action: `bot.audit.${input.action}`,
    targetType: "slack_user",
    targetId: input.targetSlackId ?? "none",
    reason: auditReason(input.reason),
    after: { actorKind: input.actorKind, result: input.result },
  };
}
