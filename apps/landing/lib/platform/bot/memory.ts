// Pure rules for the bot's per-person memory: historical facts and deletion.
// No database; every function has a bun test (memory.test.ts). The database wrappers are in memory-data.ts.
//
// API:
//   MEMORY_RETENTION_DAYS = 180 (counted from when the fact was last updated)
//   parseMemoryRead(url) -> Check<MemoryRead>        { slackId, viewerSlackId, reason }; a reason is required when the viewer is not the person
//   parseMemoryReadBody(body) -> Check<MemoryRead>   the same, from the POST body the current bot sends (the reason stays out of the URL)
//   parseMemoryDelete(body) -> Check<MemoryDelete>   { slackId, id | null }
//   parseConsent(body) -> Check<ConsentWrite>        { slackId, optedIn }
//   memoryFactView(row) -> MemoryFactView
//   memoryViewAuditRow(viewerSlackId, slackId, reason) -> AuditInput   names the two people and the reason, never the facts
import { auditReason, type AuditInput } from "../audit";
import { checkBool, checkFields, checkPersonSlackId, checkQueryKeys, checkRouteId, checkText, nullableWith, type Check } from "./auth";

export const MEMORY_REASON_MAX = 200;
export const MEMORY_RETENTION_DAYS = 180;
const READ_KEYS = ["slackId", "viewerSlackId", "reason"];
const DELETE_FIELDS = ["slackId", "id"];
const CONSENT_FIELDS = ["slackId", "optedIn"];

export type MemoryRead = { slackId: string; viewerSlackId: string; reason: string | null };
export type MemoryDelete = { slackId: string; id: string | null };
export type ConsentWrite = { slackId: string; optedIn: false };
export type MemoryFactView = { id: string; text: string; sourceTs: string; createdAt: string; updatedAt: string };

function fail<T>(message: string): Check<T> {
  return { ok: false, message };
}

export function parseMemoryRead(url: URL): Check<MemoryRead> {
  const keys = checkQueryKeys(url, READ_KEYS);
  if (!keys.ok) return keys;
  const slackId = checkPersonSlackId(url.searchParams.get("slackId"), "slackId");
  if (!slackId.ok) return slackId;
  const viewer = checkPersonSlackId(url.searchParams.get("viewerSlackId"), "viewerSlackId");
  if (!viewer.ok) return viewer;
  return readReason(url.searchParams.get("reason") ?? undefined, { slackId: slackId.value, viewerSlackId: viewer.value });
}

export function parseMemoryReadBody(body: unknown): Check<MemoryRead> {
  const fields = checkFields(body, READ_KEYS);
  if (!fields.ok) return fields;
  const slackId = checkPersonSlackId(fields.value.slackId, "slackId");
  if (!slackId.ok) return slackId;
  const viewer = checkPersonSlackId(fields.value.viewerSlackId, "viewerSlackId");
  if (!viewer.ok) return viewer;
  return readReason(fields.value.reason, { slackId: slackId.value, viewerSlackId: viewer.value });
}

// Someone reading another person's memory must say why. A person reading their own needs no reason; one given is still checked.
function readReason(raw: unknown, readers: Omit<MemoryRead, "reason">): Check<MemoryRead> {
  const other = readers.viewerSlackId !== readers.slackId;
  if ((raw === undefined || raw === null) && !other) return { ok: true, value: { ...readers, reason: null } };
  const reason = checkText(raw ?? "", "reason", MEMORY_REASON_MAX, other);
  if (!reason.ok) return reason;
  return { ok: true, value: { ...readers, reason: reason.value || null } };
}

export function parseMemoryDelete(body: unknown): Check<MemoryDelete> {
  const fields = checkFields(body, DELETE_FIELDS);
  if (!fields.ok) return fields;
  const slackId = checkPersonSlackId(fields.value.slackId, "slackId");
  if (!slackId.ok) return slackId;
  const id = nullableWith(fields.value.id, (raw) => checkRouteId(raw, "id"));
  if (!id.ok) return id;
  return { ok: true, value: { slackId: slackId.value, id: id.value } };
}

export function parseConsent(body: unknown): Check<ConsentWrite> {
  const fields = checkFields(body, CONSENT_FIELDS);
  if (!fields.ok) return fields;
  const slackId = checkPersonSlackId(fields.value.slackId, "slackId");
  if (!slackId.ok) return slackId;
  const optedIn = checkBool(fields.value.optedIn, "optedIn");
  if (!optedIn.ok) return optedIn;
  if (optedIn.value) return fail("New memory opt-ins are closed");
  return { ok: true, value: { slackId: slackId.value, optedIn: false } };
}

export function memoryFactView(row: { id: string; text: string; sourceTs: string; createdAt: Date; updatedAt: Date }): MemoryFactView {
  return {
    id: row.id,
    text: row.text,
    sourceTs: row.sourceTs,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function memoryViewAuditRow(viewerSlackId: string, slackId: string, reason: string): AuditInput {
  return {
    actorId: `slack:${viewerSlackId}`,
    action: "bot.memory.view",
    targetType: "slack_user",
    targetId: slackId,
    reason: auditReason(reason),
  };
}
