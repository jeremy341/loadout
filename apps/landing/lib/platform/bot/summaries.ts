// Pure rules for the daily channel summaries: bullets only, one row per channel and day. No database; every function has a bun test
// (summaries.test.ts). The database wrappers are in summaries-data.ts.
//
// API:
//   SUMMARY_BULLETS_MAX = 10, SUMMARY_BULLET_MAX = 300, SUMMARY_RETENTION_DAYS = 60 (counted from the summary's day)
//   checkDay(raw, field) -> Check<string>                 a real calendar day, YYYY-MM-DD
//   parseSummaryGet(url) -> Check<SummaryKey>             { channelId, day }
//   parseSummaryPut(body) -> Check<SummaryPut>            { channelId, day, bullets }: 1 to 10 bullets, each scrubbed
//   parseSummaryDelete(body) -> Check<SummaryDelete>      { adminSlackId, channelId, day | null }
//   dayStart(day) -> Date                                 midnight UTC on that day
//   summaryCutoff(now) -> Date                            summaries on or before this day are past retention
//   summaryView(row) -> SummaryView                       { bullets, createdAt }
//   summaryDeleteAuditRow(adminSlackId, channelId) -> AuditInput   the channel and the admin, never the bullets
import type { AuditInput } from "../audit";
import { checkChannelSlackId, checkFields, checkPersonSlackId, checkQueryKeys, checkText, isNonEmptyBatch, nullableWith, type Check } from "./auth";
import { storedText } from "./stored-text";

export const SUMMARY_BULLETS_MAX = 10;
export const SUMMARY_BULLET_MAX = 300;
export const SUMMARY_RETENTION_DAYS = 60;
const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const GET_KEYS = ["channelId", "day"];
const PUT_FIELDS = ["channelId", "day", "bullets"];
const DELETE_FIELDS = ["adminSlackId", "channelId", "day"];

export type SummaryKey = { channelId: string; day: string };
export type SummaryPut = SummaryKey & { bullets: string[] };
export type SummaryDelete = { adminSlackId: string; channelId: string; day: string | null };
export type SummaryView = { bullets: string[]; createdAt: string };

export function checkDay(raw: unknown, field: string): Check<string> {
  if (typeof raw !== "string" || !DAY.test(raw)) return { ok: false, message: `${field} must be a day as YYYY-MM-DD` };
  // A day that does not exist (2026-02-31, 2026-13-01) either fails to parse or rounds to another day, so it is refused.
  const time = Date.parse(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== raw) return { ok: false, message: `${field} must be a real day` };
  return { ok: true, value: raw };
}

export function parseSummaryGet(url: URL): Check<SummaryKey> {
  const keys = checkQueryKeys(url, GET_KEYS);
  if (!keys.ok) return keys;
  return summaryKey(url.searchParams.get("channelId"), url.searchParams.get("day"));
}

function summaryKey(rawChannel: unknown, rawDay: unknown): Check<SummaryKey> {
  const channel = checkChannelSlackId(rawChannel, "channelId");
  if (!channel.ok) return channel;
  const day = checkDay(rawDay, "day");
  if (!day.ok) return day;
  return { ok: true, value: { channelId: channel.value, day: day.value } };
}

export function parseSummaryPut(body: unknown): Check<SummaryPut> {
  const fields = checkFields(body, PUT_FIELDS);
  if (!fields.ok) return fields;
  const key = summaryKey(fields.value.channelId, fields.value.day);
  if (!key.ok) return key;
  const bullets = parseBullets(fields.value.bullets);
  if (!bullets.ok) return bullets;
  return { ok: true, value: { ...key.value, bullets: bullets.value } };
}

function parseBullets(raw: unknown): Check<string[]> {
  if (!isNonEmptyBatch(raw, SUMMARY_BULLETS_MAX)) return { ok: false, message: `bullets must hold 1 to ${SUMMARY_BULLETS_MAX} items` };
  const out: string[] = [];
  for (const item of raw) {
    const text = checkText(item, "bullet", SUMMARY_BULLET_MAX, true);
    if (!text.ok) return text;
    out.push(storedText(text.value, SUMMARY_BULLET_MAX));
  }
  return { ok: true, value: out };
}

export function parseSummaryDelete(body: unknown): Check<SummaryDelete> {
  const fields = checkFields(body, DELETE_FIELDS);
  if (!fields.ok) return fields;
  const admin = checkPersonSlackId(fields.value.adminSlackId, "adminSlackId");
  if (!admin.ok) return admin;
  const channel = checkChannelSlackId(fields.value.channelId, "channelId");
  if (!channel.ok) return channel;
  const day = nullableWith(fields.value.day, (raw) => checkDay(raw, "day"));
  if (!day.ok) return day;
  return { ok: true, value: { adminSlackId: admin.value, channelId: channel.value, day: day.value } };
}

export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

// A summary's day is kept 60 days: at or before today minus 60 UTC days, it has run out.
export function summaryCutoff(now: Date): Date {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(today - SUMMARY_RETENTION_DAYS * DAY_MS);
}

export function summaryView(row: { bullets: string[]; createdAt: Date }): SummaryView {
  return { bullets: row.bullets, createdAt: row.createdAt.toISOString() };
}

export function summaryDeleteAuditRow(adminSlackId: string, channelId: string): AuditInput {
  return {
    actorId: `slack:${adminSlackId}`,
    action: "bot.summary.delete",
    targetType: "slack_channel",
    targetId: channelId,
    reason: "Channel summary deleted by an admin in Slack",
  };
}
