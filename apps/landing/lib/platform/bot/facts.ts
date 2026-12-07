// Pure rules for the community facts the bot repeats. A fact is about the community, never about a person. No database; every
// function has a bun test (facts.test.ts). The database wrappers are in facts-data.ts.
//
// API:
//   FACTS_MAX = 50, FACT_TEXT_MAX = 300
//   parseFactAdd(body) -> Check<FactAdd>        { adminSlackId, text }: strict; the text is trimmed and at most 300 characters
//   parseFactRemove(body) -> Check<FactRemove>  { adminSlackId, id }
//   factView(row) -> FactView                   { id, text, createdAt } with an ISO time
//   factAuditRow(action, adminSlackId, factId) -> AuditInput   the row holds the fact's id, never its text
import type { AuditInput } from "../audit";
import { checkFields, checkPersonSlackId, checkRouteId, checkText, type Check } from "./auth";

export const FACTS_MAX = 50;
export const FACT_TEXT_MAX = 300;
const ADD_FIELDS = ["adminSlackId", "text"];
const REMOVE_FIELDS = ["adminSlackId", "id"];
const REASONS = {
  add: "Community fact added by an admin in Slack",
  remove: "Community fact removed by an admin in Slack",
} as const;

export type FactAdd = { adminSlackId: string; text: string };
export type FactRemove = { adminSlackId: string; id: string };
export type FactView = { id: string; text: string; createdAt: string };

export function parseFactAdd(body: unknown): Check<FactAdd> {
  const fields = checkFields(body, ADD_FIELDS);
  if (!fields.ok) return fields;
  const admin = checkPersonSlackId(fields.value.adminSlackId, "adminSlackId");
  if (!admin.ok) return admin;
  const text = checkText(fields.value.text, "text", FACT_TEXT_MAX, true);
  if (!text.ok) return text;
  return { ok: true, value: { adminSlackId: admin.value, text: text.value } };
}

export function parseFactRemove(body: unknown): Check<FactRemove> {
  const fields = checkFields(body, REMOVE_FIELDS);
  if (!fields.ok) return fields;
  const admin = checkPersonSlackId(fields.value.adminSlackId, "adminSlackId");
  if (!admin.ok) return admin;
  const id = checkRouteId(fields.value.id, "id");
  if (!id.ok) return id;
  return { ok: true, value: { adminSlackId: admin.value, id: id.value } };
}

export function factView(row: { id: string; text: string; createdAt: Date }): FactView {
  return { id: row.id, text: row.text, createdAt: row.createdAt.toISOString() };
}

export function factAuditRow(action: keyof typeof REASONS, adminSlackId: string, factId: string): AuditInput {
  return {
    actorId: `slack:${adminSlackId}`,
    action: `bot.fact.${action}`,
    targetType: "bot_fact",
    targetId: factId,
    reason: REASONS[action],
  };
}
