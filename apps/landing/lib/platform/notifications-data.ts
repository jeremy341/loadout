// The record of each notice and the switches. Server only (uses the database). Every write goes through the pure rules in
// notifications.ts. The message itself goes out on Slack (notices.ts); no page lists these rows, which name no sender, are part
// of a person's data export and are deleted after RETENTION_DAYS.
//
// API:
//   notify(personId, kind, draft)          -> NotifyResult   { ok: true, sent } | { ok: false, message }. sent is false when the
//                                             person is missing or banned, or has turned this kind off (MANDATORY_KINDS ignore both
//                                             the switch and a ban). A bad draft returns ok false.
//   getPrefs(personId)                     -> Record<NotificationKind, boolean>   every kind, default on
//   setPref(personId, rawKind, enabled)    -> WriteResult
//   cleanupOldNotifications(now?)          -> number         deletes rows older than RETENTION_DAYS; run from a scheduled job
import { db } from "./db";
import {
  checkNotification,
  checkPrefKind,
  type NotificationDraft,
  type NotificationKind,
  prefsView,
  retentionCutoff,
  isKindEnabled,
  isMandatory,
} from "./notifications";
import { createRateLimiter } from "./rate-limit";

export type NotifyResult = { ok: true; sent: boolean } | { ok: false; message: string };
export type WriteResult = { ok: true } | { ok: false; message: string };


// One limiter for every write. The key says which write and who, so one busy person cannot slow someone else. Notices are counted
// per recipient and kind, so a run of follows from someone else cannot use up the room for a verdict or a ban notice.
const writeLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const SLOW_DOWN = "Slow down a little and try again.";

export async function notify(personId: string, rawKind: NotificationKind, draft: NotificationDraft): Promise<NotifyResult> {
  const check = checkNotification(rawKind, draft);
  if (!check.ok) return check;
  const { kind, title, body, href } = check.value;
  if (!writeLimiter.check(`notify:${personId}:${kind}`).ok) return { ok: false, message: SLOW_DOWN };

  const person = await db().person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  if (!person || (person.bannedAt && !isMandatory(kind))) return { ok: true, sent: false };
  const prefs = await db().notificationPref.findMany({ where: { personId }, select: { kind: true, enabled: true } });
  if (!isKindEnabled(kind, prefs)) return { ok: true, sent: false };

  await db().notification.create({ data: { personId, kind, title, body, href } });
  return { ok: true, sent: true };
}

export async function getPrefs(personId: string): Promise<Record<NotificationKind, boolean>> {
  const rows = await db().notificationPref.findMany({ where: { personId }, select: { kind: true, enabled: true } });
  return prefsView(rows);
}

export async function setPref(personId: string, rawKind: unknown, enabled: boolean): Promise<WriteResult> {
  const kind = checkPrefKind(rawKind);
  if (!kind) return { ok: false, message: "That notification kind does not exist." };
  if (!writeLimiter.check(`pref:${personId}`).ok) return { ok: false, message: SLOW_DOWN };
  await db().notificationPref.upsert({
    where: { personId_kind: { personId, kind } },
    create: { personId, kind, enabled },
    update: { enabled },
  });
  return { ok: true };
}

export async function cleanupOldNotifications(now: Date = new Date()): Promise<number> {
  const result = await db().notification.deleteMany({ where: { createdAt: { lt: retentionCutoff(now) } } });
  return result.count;
}
