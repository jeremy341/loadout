// The record of each notice. Server only (uses the database). Every write goes through the pure rules in
// notifications.ts. The message itself goes out on Slack (notices.ts); no page lists these rows, which name no sender, are part
// of a person's data export and are deleted after RETENTION_DAYS.
//
// API:
//   notify(personId, kind, draft)          -> NotifyResult   { ok: true, sent } | { ok: false, message }. sent is false when the
//                                             person is missing or banned (MANDATORY_KINDS ignore a ban). A bad draft returns ok false.
//   cleanupOldNotifications(now?)          -> number         deletes rows older than RETENTION_DAYS; run from a scheduled job
import { db } from "./db";
import { checkNotification, type NotificationDraft, type NotificationKind, retentionCutoff, isMandatory } from "./notifications";
import { createRateLimiter } from "./rate-limit";

export type NotifyResult = { ok: true; sent: boolean } | { ok: false; message: string };

// Notices are counted per recipient and kind, so a run of follows from someone else cannot use up the room for a verdict or a ban notice.
const writeLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const SLOW_DOWN = "Slow down a little and try again.";

export async function notify(personId: string, rawKind: NotificationKind, draft: NotificationDraft): Promise<NotifyResult> {
  const check = checkNotification(rawKind, draft);
  if (!check.ok) return check;
  const { kind, title, body, href } = check.value;
  if (!writeLimiter.check(`notify:${personId}:${kind}`).ok) return { ok: false, message: SLOW_DOWN };

  const person = await db().person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  if (!person || (person.bannedAt && !isMandatory(kind))) return { ok: true, sent: false };

  await db().notification.create({ data: { personId, kind, title, body, href } });
  return { ok: true, sent: true };
}

export async function cleanupOldNotifications(now: Date = new Date()): Promise<number> {
  const result = await db().notification.deleteMany({ where: { createdAt: { lt: retentionCutoff(now) } } });
  return result.count;
}
