// Pure rules for the channel tone notes (one row) and the people who have opted out of style learning. No database; every function
// has a bun test (style.test.ts). The database wrappers are in style-data.ts.
//
// API:
//   STYLE_NOTES_MAX = 1500, STYLE_ROW_ID = "channel"
//   parseStylePut(body) -> Check<string>                 { notes }: trimmed, 1 to 1500 characters, scrubbed
//   parseStyleDelete(body) -> Check<string>              { adminSlackId } -> the admin's id
//   parseOptOut(body) -> Check<OptOutWrite>              { slackId, optedOut }
//   styleView(row | null) -> StyleView                   { notes, updatedAt } with null for no notes
//   styleClearAuditRow(adminSlackId) -> AuditInput       names the admin and the fixed row, never the notes
import type { AuditInput } from "../audit";
import { checkBool, checkFields, checkPersonSlackId, checkText, type Check } from "./auth";
import { storedText } from "./stored-text";

export const STYLE_NOTES_MAX = 1500;
export const STYLE_ROW_ID = "channel";

export type OptOutWrite = { slackId: string; optedOut: boolean };
export type StyleView = { notes: string | null; updatedAt: string | null };

export function parseStylePut(body: unknown): Check<string> {
  const fields = checkFields(body, ["notes"]);
  if (!fields.ok) return fields;
  const notes = checkText(fields.value.notes, "notes", STYLE_NOTES_MAX, true);
  if (!notes.ok) return notes;
  return { ok: true, value: storedText(notes.value, STYLE_NOTES_MAX) };
}

export function parseStyleDelete(body: unknown): Check<string> {
  const fields = checkFields(body, ["adminSlackId"]);
  if (!fields.ok) return fields;
  const admin = checkPersonSlackId(fields.value.adminSlackId, "adminSlackId");
  if (!admin.ok) return admin;
  return { ok: true, value: admin.value };
}

export function parseOptOut(body: unknown): Check<OptOutWrite> {
  const fields = checkFields(body, ["slackId", "optedOut"]);
  if (!fields.ok) return fields;
  const slackId = checkPersonSlackId(fields.value.slackId, "slackId");
  if (!slackId.ok) return slackId;
  const optedOut = checkBool(fields.value.optedOut, "optedOut");
  if (!optedOut.ok) return optedOut;
  return { ok: true, value: { slackId: slackId.value, optedOut: optedOut.value } };
}

export function styleView(row: { notes: string | null; updatedAt: Date } | null): StyleView {
  if (!row) return { notes: null, updatedAt: null };
  return { notes: row.notes, updatedAt: row.updatedAt.toISOString() };
}

export function styleClearAuditRow(adminSlackId: string): AuditInput {
  return {
    actorId: `slack:${adminSlackId}`,
    action: "bot.style.clear",
    targetType: "bot_style",
    targetId: STYLE_ROW_ID,
    reason: "Channel tone notes cleared by an admin in Slack",
  };
}
