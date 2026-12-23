// A message staff type themselves: the Notify page (one builder or everyone), the Builders page's mass Notify and the message to a
// reviewer. Pixl writes the Notify ones to its in-app list only; here each also goes out as a DM from Hannes. The recipient's
// "team-message" switch is honoured and banned people are left out. The action that calls this has already checked the role.
//
// Every send is rate limited per sender and writes one audit row with the title and the counts, never the message text.
//
// API:
//   STAFF_MESSAGE_LIMITS                         one person: 30 a minute. Several or everyone: 5 an hour
//   sendStaffMessage({ actorId, recipients, title, body, now? }) -> { ok: true, count, dms } | { ok: false, message }
//       recipients: a list of person ids, or "everyone". count is who got the in-app row, dms how many DMs were queued.
//   findRecipients(refs) -> person ids           for the ids and handles the staff pages post
import { randomUUID } from "crypto";
import { recordAudit } from "./audit";
import { noticeKind, notificationText } from "./bot/outbox";
import { isSlackId } from "./bot/auth";
import { db } from "./db";
import { checkNotification } from "./notifications";
import { checkLimit } from "./rate-limit-db";

export const STAFF_MESSAGE_LIMITS = Object.freeze({
  one: { limit: 30, windowMs: 60_000 },
  many: { limit: 5, windowMs: 3_600_000 },
});
const KIND = "team-message";
const CHUNK = 500;

export type StaffMessageResult = { ok: true; count: number; dms: number } | { ok: false; message: string };

function chunks<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK));
}

export async function sendStaffMessage(input: {
  actorId: string;
  recipients: readonly string[] | "everyone";
  title: string;
  body: string;
  now?: Date;
}): Promise<StaffMessageResult> {
  const check = checkNotification(KIND, { title: input.title, body: input.body });
  if (!check.ok) return check;
  const { title, body } = check.value;
  if (!body) return { ok: false, message: "Write a message." };
  const ids = input.recipients === "everyone" ? null : [...new Set(input.recipients)];
  if (ids && ids.length === 0) return { ok: false, message: "Choose at least one person." };

  const single = ids?.length === 1;
  const limit = STAFF_MESSAGE_LIMITS[single ? "one" : "many"];
  const slot = await checkLimit({ key: `staff-message:${single ? "one" : "many"}:${input.actorId}`, ...limit, now: (input.now ?? new Date()).getTime() });
  if (!slot.ok) return { ok: false, message: `That is too many messages at once. Try again in ${Math.ceil(slot.resetSeconds / 60)} minutes.` };

  const people = await db().person.findMany({
    where: { bannedAt: null, ...(ids ? { id: { in: ids } } : {}), notificationPrefs: { none: { kind: KIND, enabled: false } } },
    select: { id: true, slackId: true },
  });
  if (people.length === 0) return { ok: false, message: "Nobody there takes team messages, so nothing was sent." };

  const sendId = randomUUID();
  const items = people.flatMap((person) =>
    isSlackId(person.slackId)
      ? [{ kind: noticeKind(KIND), slackId: person.slackId, text: notificationText(title, body), dedupeKey: `${noticeKind(KIND)}:${person.id}:${sendId}` }]
      : [],
  );
  // One transaction: a send is either recorded and queued for everyone, or not at all.
  await db().$transaction(async (tx) => {
    for (const part of chunks(people)) await tx.notification.createMany({ data: part.map((person) => ({ personId: person.id, kind: KIND, title, body })) });
    for (const part of chunks(items)) await tx.botOutbox.createMany({ data: part });
    await recordAudit(tx, {
      actorId: input.actorId,
      action: "notify.sent",
      targetType: single ? "person" : "broadcast",
      targetId: single ? people[0].id : sendId,
      reason: title,
      after: { audience: ids ? ids.length : "everyone", inApp: people.length, dms: items.length },
    });
  }, { timeout: 30_000 });
  return { ok: true, count: people.length, dms: items.length };
}

// The people behind the references the staff pages post (a person id, a handle, or the sample form "u-<handle>"). A sample builder
// with no account resolves to nothing, and so does a database that cannot be read.
export async function findRecipients(refs: readonly string[]): Promise<string[]> {
  if (refs.length === 0) return [];
  try {
    const handles = refs.map((ref) => ref.replace(/^u-/, ""));
    const rows = await db().person.findMany({ where: { OR: [{ id: { in: [...refs] } }, { handle: { in: handles } }] }, select: { id: true } });
    return rows.map((row) => row.id);
  } catch {
    return [];
  }
}
