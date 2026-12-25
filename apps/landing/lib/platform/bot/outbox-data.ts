// The outbox the Slack bot drains (the BotOutbox table). Server only. The rules are in outbox.ts.
//
// API:
//   enqueue(input) -> EnqueueResult                       idempotent on dedupeKey; the href must be a site path
//   enqueueNotificationDm(personId, input) -> { ok, queued } | { ok: false }
//                                                         queued only when the person has a linked Slack id, is not banned and has the kind on
//                                                         (moderation and team-access notices skip the last two).
//   enqueueThreadReply(ticket, messageId, text, client?)  a helper's dashboard reply for the bot to post into the ticket's thread.
//                                                         Encoding (the bot reads it this way): kind "ticket-reply:<ticketId>",
//                                                         slackId = the ticket's channel id, href = the ticket's message time (the
//                                                         thread), dedupeKey "ticket-reply:<ticketId>:<messageId>". href is not a site
//                                                         path here, so checkHref does not apply to this kind.
//   enqueueChannelPost(input) -> EnqueueResult            a "channel-post:<topic>" item for the bot to post into a named channel
//   enqueueTicketResolved(ticket, resolverSlackId, closedAt, client?)   a ticket closed on the dashboard: kind "ticket-resolved:<ticketId>",
//                                                         slackId = the ticket's channel id, href = the ticket's message time, dedupeKey
//                                                         "ticket-resolved:<ticketId>:<closedAt ms>". Never throws; gated by LOADOUT_TICKET_THREAD_SYNC.
//   enqueueChannelInvite(channel, personId, slackId, client?)   kind "channel-invite:<main|review>", text "invite", href null, dedupeKey
//                                                         "channel-invite:<channel>:<personId>". Cancelled invites can be queued again.
//                                                         Only an explicit backfill can requeue a failed invite.
//   cleanupBotOutbox(now) -> number                       deletes sent rows older than 7 days, except channel invites (their dedupe key
//                                                         is the once-per-person guard). Failed rows stay: queue-health counts them.
//   claimOutbox(now?, limiter?) -> OutboxItem[]           up to 20 due items; each is leased for 2 minutes so two polls never send one twice.
//                                                         Ticket replies and resolved lines come first, so a broadcast cannot hold
//                                                         them; while other items wait they take at most 15 of the 20 places.
//                                                         A direct message over its limit (dbDmLimiter, on with LOADOUT_BOT_DM_LIMITS=on) is
//                                                         deferred to the reset time. Stale invites, order alerts and ticket resolves are cancelled.
//   ackOutbox(id, slackTs?, now?)                         sent. A ticket reply with slackTs gets the Slack timestamp on its TicketMessage.
//   failOutbox(id, code, final, now?)                     order alerts fail immediately; other kinds use failDecision (outbox.ts)
import { randomUUID } from "crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { checkPrefKind, isMandatory } from "../notifications";
import { getPrefs } from "../notifications-data";
import { db } from "../db";
import { checkChannelSlackId, isSlackId } from "./auth";
import { channelPostKind, type ChannelPostTopic } from "./channel-posts";
import { CHANNEL_INVITE_PREFIX, INVITE_TEXT, inviteDedupe, inviteKind, type InviteChannel } from "./channel-invites";
import { checkLimit, refundLimit } from "../rate-limit-db";
import { ORDER_ALERT_KIND } from "./order-alerts";
import {
  checkHref,
  clipOutbox,
  clipReply,
  failDecision,
  messageIdFromDedupe,
  noticeKind,
  notificationText,
  OUTBOX_CLAIM_MAX,
  OUTBOX_LEASE_MS,
  resolverText,
  reviewDeskBase,
  sentRowsCutoff,
  siteBase,
  ticketReplyDedupe,
  ticketReplyKind,
  ticketResolvedDedupe,
  ticketResolvedKind,
  ticketThreadSyncOn,
  dmLimitsOn,
  dmWindows,
  isDirectMessageKind,
  type DmWindow,
} from "./outbox";

export type OutboxItem = { id: string; kind: string; slackId: string; text: string; href: string | null };
export type NewItem = { kind: string; slackId: string; text: string; href?: string | null; dedupeKey: string };
export type EnqueueResult = { ok: true; id: string } | { ok: false; message: string };
export type NotificationInput = { kind: string; title: string; body?: string; href?: string | null; dedupeKey?: string };

type Client = Pick<PrismaClient, "botOutbox">;

async function put(client: Client, row: { kind: string; slackId: string; text: string; href: string | null; dedupeKey: string }) {
  return client.botOutbox.upsert({
    where: { dedupeKey: row.dedupeKey },
    update: {},
    create: { kind: row.kind, slackId: row.slackId, text: row.text, href: row.href, dedupeKey: row.dedupeKey },
    select: { id: true },
  });
}

export async function enqueue(input: NewItem, client?: Client): Promise<EnqueueResult> {
  if (!isSlackId(input.slackId)) return { ok: false, message: "slackId must be a Slack id" };
  if (input.dedupeKey.trim() === "") return { ok: false, message: "dedupeKey is required" };
  const href = checkHref(input.href, siteBase(), reviewDeskBase());
  if (!href.ok) return { ok: false, message: href.message };
  const row = await put(client ?? db(), { kind: input.kind, slackId: input.slackId, text: clipOutbox(input.text), href: href.value, dedupeKey: input.dedupeKey });
  return { ok: true, id: row.id };
}

export async function enqueueNotificationDm(
  personId: string,
  input: NotificationInput,
): Promise<{ ok: true; queued: boolean } | { ok: false; message: string }> {
  const kind = checkPrefKind(input.kind);
  if (!kind) return { ok: false, message: "unknown notification kind" };
  const person = await db().person.findUnique({ where: { id: personId }, select: { slackId: true, bannedAt: true } });
  if (!person || (person.bannedAt && !isMandatory(kind)) || !isSlackId(person.slackId)) return { ok: true, queued: false };
  const prefs = await getPrefs(personId);
  if (!prefs[kind]) return { ok: true, queued: false };
  const result = await enqueue({
    kind: noticeKind(kind),
    slackId: person.slackId,
    text: notificationText(input.title, input.body),
    href: input.href ?? null,
    dedupeKey: `${noticeKind(kind)}:${personId}:${input.dedupeKey ?? randomUUID()}`,
  });
  if (!result.ok) return result;
  return { ok: true, queued: true };
}

export async function enqueueThreadReply(
  ticket: { id: string; channelId: string; messageTs: string },
  messageId: string,
  text: string,
  client: Client = db(),
): Promise<void> {
  await put(client, {
    kind: ticketReplyKind(ticket.id),
    slackId: ticket.channelId,
    text: clipReply(text),
    href: ticket.messageTs,
    dedupeKey: ticketReplyDedupe(ticket.id, messageId),
  });
}

// The bot adds a "resolved" line to the ticket's thread, queued after the resolve has committed. The href is the message time, so it is
// not a site path and checkHref does not apply. A failure is logged and never fails the resolve.
export async function enqueueTicketResolved(
  ticket: { id: string; channelId: string; messageTs: string },
  resolverSlackId: string,
  closedAt: Date,
  client?: Client,
): Promise<void> {
  if (!ticketThreadSyncOn()) return;
  try {
    await put(client ?? db(), {
      kind: ticketResolvedKind(ticket.id),
      slackId: ticket.channelId,
      text: resolverText(resolverSlackId),
      href: ticket.messageTs,
      dedupeKey: ticketResolvedDedupe(ticket.id, closedAt.getTime()),
    });
  } catch {
    console.warn("ticket.resolved_not_queued");
  }
}

export function inviteCanRequeue(status: string, retryFailed: boolean): boolean {
  return status === "cancelled" || (retryFailed && status === "failed");
}

// Keep the dedupe key and give a requeued invite a new delivery id so a stale claim or report cannot affect it.
export async function enqueueChannelInvite(
  channel: InviteChannel,
  personId: string,
  slackId: string,
  { client, retryFailed = false }: { client?: Client; retryFailed?: boolean } = {},
): Promise<"queued" | "already"> {
  const c = client ?? db();
  const dedupeKey = inviteDedupe(channel, personId);
  const statuses = retryFailed ? ["cancelled", "failed"] : ["cancelled"];
  const revived = await c.botOutbox.updateMany({
    where: { dedupeKey, status: { in: statuses } },
    data: { id: randomUUID(), slackId, status: "pending", attempts: 0, lastError: null, nextAttemptAt: new Date() },
  });
  if (revived.count) return "queued";

  const created = await c.botOutbox.createMany({
    data: { kind: inviteKind(channel), slackId, text: INVITE_TEXT, href: null, dedupeKey },
    skipDuplicates: true,
  });
  return created.count ? "queued" : "already";
}

// Queues a top-level post into a named channel, as the "channel-post:<topic>" kind. The channel id and the href are checked as for any
// other item.
export async function enqueueChannelPost(input: {
  topic: ChannelPostTopic;
  channelId: string;
  text: string;
  href: string | null;
  dedupeKey: string;
}, client?: Client): Promise<EnqueueResult> {
  const channel = checkChannelSlackId(input.channelId, "channelId");
  if (!channel.ok) return { ok: false, message: channel.message };
  return enqueue({ kind: channelPostKind(input.topic), slackId: channel.value, text: input.text, href: input.href, dedupeKey: input.dedupeKey }, client);
}

function toItem(row: { id: string; kind: string; slackId: string; text: string; href: string | null }): OutboxItem {
  return { id: row.id, kind: row.kind, slackId: row.slackId, text: row.text, href: row.href };
}

type DueRow = Parameters<typeof toItem>[0] & { dedupeKey: string };

const TICKET_RESOLVED_PREFIX = ticketResolvedKind("");

function recipientMatches(person: { slackId: string | null; bannedAt: Date | null } | null, slackId: string): boolean {
  return person?.slackId === slackId && person.bannedAt === null;
}

async function currentInvite(row: DueRow): Promise<boolean> {
  const personId = row.dedupeKey.slice(row.kind.length + 1);
  const person = await db().person.findUnique({ where: { id: personId }, select: { slackId: true, bannedAt: true } });
  return recipientMatches(person, row.slackId);
}

async function currentAlert(row: DueRow): Promise<boolean> {
  const personId = row.dedupeKey.slice(row.dedupeKey.lastIndexOf(":") + 1);
  const fulfiller = await db().fulfiller.findUnique({
    where: { personId },
    select: { alertsOn: true, person: { select: { slackId: true, bannedAt: true } } },
  });
  return fulfiller?.alertsOn === true && recipientMatches(fulfiller.person, row.slackId);
}

async function currentClosure(row: DueRow): Promise<boolean> {
  const ticketId = row.kind.slice(TICKET_RESOLVED_PREFIX.length);
  const ticket = await db().ticket.findUnique({ where: { id: ticketId }, select: { status: true, closedAt: true } });
  if (ticket?.status !== "closed" || !ticket.closedAt) return false;
  return row.dedupeKey === ticketResolvedDedupe(ticketId, ticket.closedAt.getTime());
}

async function eligibleToClaim(row: DueRow): Promise<boolean> {
  if (row.kind.startsWith(CHANNEL_INVITE_PREFIX)) return currentInvite(row);
  if (row.kind === ORDER_ALERT_KIND) return currentAlert(row);
  if (row.kind.startsWith(TICKET_RESOLVED_PREFIX)) return currentClosure(row);
  return true;
}

async function validateDueRow(row: DueRow, now: Date): Promise<boolean> {
  try {
    if (await eligibleToClaim(row)) return true;
    await db().botOutbox.updateMany({
      where: { id: row.id, status: "pending", nextAttemptAt: { lte: now } },
      data: { status: "cancelled", lastError: null },
    });
  } catch {
    // Leave the row pending for another poll when eligibility cannot be determined.
    console.warn("outbox.revalidation_failed");
  }
  return false;
}

// One direct message's slot: taken in every window, or refused with the time the first full window resets.
export type DmSlot = { ok: true } | { ok: false; resetAt: Date };
export type DmLimiter = { take(slackId: string, now: Date): Promise<DmSlot>; giveBack(slackId: string, now: Date): Promise<void> };

// Gives back one hit in each window. A refused check, or a claim that lost the race, spends nothing.
async function refundAll(windows: readonly DmWindow[], now: Date): Promise<void> {
  for (const window of windows) await refundLimit({ key: window.key, windowMs: window.windowMs, now: now.getTime() });
}

// The database limiter. The windows are checked in order; the first full one refuses and every hit made so far is given back.
export const dbDmLimiter: DmLimiter = {
  async take(slackId, now) {
    const taken: DmWindow[] = [];
    for (const window of dmWindows(slackId)) {
      taken.push(window);
      const result = await checkLimit({ ...window, now: now.getTime() });
      if (!result.ok) {
        await refundAll(taken, now);
        return { ok: false, resetAt: result.resetAt };
      }
    }
    return { ok: true };
  },
  giveBack: (slackId, now) => refundAll(dmWindows(slackId), now),
};

function limiterFromEnv(): DmLimiter | null {
  return dmLimitsOn() ? dbDmLimiter : null;
}

// The conditional update is the claim: a poll that loses the race sees count 0 and skips the row.
async function leaseRow(id: string, now: Date): Promise<boolean> {
  const until = new Date(now.getTime() + OUTBOX_LEASE_MS);
  const won = await db().botOutbox.updateMany({ where: { id, status: "pending", nextAttemptAt: { lte: now } }, data: { nextAttemptAt: until } });
  return won.count === 1;
}

// A held message moves to the reset time: it stays pending, stops sitting at the head of the due list, and is tried again when its window is open.
async function deferRow(id: string, resetAt: Date, now: Date): Promise<null> {
  await db().botOutbox.updateMany({
    where: { id, status: "pending", nextAttemptAt: { lte: now } },
    data: { nextAttemptAt: resetAt },
  });
  return null;
}

async function claimRow(row: DueRow, now: Date, limiter: DmLimiter | null): Promise<OutboxItem | null> {
  if (!limiter || !isDirectMessageKind(row.kind)) return (await leaseRow(row.id, now)) ? toItem(row) : null;
  const slot = await limiter.take(row.slackId, now);
  if (!slot.ok) return deferRow(row.id, slot.resetAt, now);
  if (await leaseRow(row.id, now)) return toItem(row);
  await limiter.giveBack(row.slackId, now);
  return null;
}

// What a person in a help thread is waiting for. These go ahead of everything else, but while other items wait they leave a
// quarter of each poll to them, so a broadcast keeps moving however many replies are queued.
const THREAD_ROWS: Prisma.BotOutboxWhereInput[] = [{ kind: { startsWith: ticketReplyKind("") } }, { kind: { startsWith: TICKET_RESOLVED_PREFIX } }];
const THREAD_CLAIM_MAX = 15;

async function dueRows(now: Date) {
  const find = (where: Prisma.BotOutboxWhereInput) =>
    db().botOutbox.findMany({
      where: { status: "pending", nextAttemptAt: { lte: now }, ...where },
      orderBy: { nextAttemptAt: "asc" },
      take: OUTBOX_CLAIM_MAX,
    });
  const [thread, rest] = await Promise.all([find({ OR: THREAD_ROWS }), find({ NOT: { OR: THREAD_ROWS } })]);
  const kept = Math.min(rest.length, OUTBOX_CLAIM_MAX - THREAD_CLAIM_MAX);
  const first = thread.slice(0, OUTBOX_CLAIM_MAX - kept);
  return [...first, ...rest.slice(0, OUTBOX_CLAIM_MAX - first.length)];
}

export async function claimOutbox(now = new Date(), limiter: DmLimiter | null = limiterFromEnv()): Promise<OutboxItem[]> {
  const due = await dueRows(now);
  const claimed: OutboxItem[] = [];
  for (const row of due) {
    if (!(await validateDueRow(row, now))) continue;
    const item = await claimRow(row, now, limiter);
    if (item) claimed.push(item);
  }
  return claimed;
}

export async function ackOutbox(id: string, slackTs: string | null, now = new Date()): Promise<{ ok: true } | { ok: false; code: "not_found" }> {
  const row = await db().botOutbox.findUnique({ where: { id } });
  if (!row) return { ok: false, code: "not_found" };
  const messageId = slackTs ? messageIdFromDedupe(row.dedupeKey) : null;
  await db().$transaction(async (tx) => {
    // The conditional update is the ack: only the writer that actually flips a pending row to sent increments attempts or
    // stamps the ticket message. A second ack (or a fail that started just before it) sees count 0 and changes nothing.
    const won = await tx.botOutbox.updateMany({
      where: { id, status: { notIn: ["sent", "cancelled"] } },
      data: { status: "sent", sentAt: now, attempts: { increment: 1 }, lastError: null, nextAttemptAt: now },
    });
    if (won.count === 1 && messageId && slackTs) await tx.ticketMessage.updateMany({ where: { id: messageId }, data: { slackTs } });
  });
  return { ok: true };
}

export async function failOutbox(
  id: string,
  code: string,
  final: boolean,
  now = new Date(),
): Promise<{ ok: true; status: string } | { ok: false; code: "not_found" }> {
  for (;;) {
    const row = await db().botOutbox.findUnique({ where: { id } });
    if (!row) return { ok: false, code: "not_found" };
    if (row.status !== "pending") return { ok: true, status: row.status };
    const attempts = row.attempts + 1;
    const decision = failDecision(attempts, code, final || row.kind === ORDER_ALERT_KIND);
    const data =
      decision.status === "pending"
        ? { status: "pending", attempts, lastError: code, nextAttemptAt: new Date(now.getTime() + decision.delayMs) }
        : { status: "failed", attempts, lastError: code, nextAttemptAt: now };
    // CAS on both status and the exact attempt count. A concurrent ack (status sent) or another failure (attempts moved on)
    // makes this match 0 rows; re-read and recompute instead of overwriting a newer attempt count with a stale one.
    const won = await db().botOutbox.updateMany({ where: { id, status: "pending", attempts: row.attempts }, data });
    if (won.count !== 1) continue;
    // A public verdict post that will never be sent: the owners are told. Loaded late, so the outbox does not depend on the notices.
    if (data.status === "failed" && row.kind === channelPostKind("review-verdict")) {
      const { tellOwnersPostFailed } = await import("../verdict-alerts");
      await tellOwnersPostFailed({ key: row.dedupeKey, code, href: row.href });
    }
    return { ok: true, status: data.status };
  }
}

// The retention sweep (session-cleanup). Sent rows past the keep time go. Failed rows stay, because queue-health counts them. Channel
// invites stay too: their dedupe key is the once-per-person guard, so a removed row would let a backfill queue the same invite again.
// Code host delivery deduplication lasts only as long as its sent row (7 days).
export async function cleanupBotOutbox(now: Date): Promise<number> {
  const result = await db().botOutbox.deleteMany({
    where: { status: "sent", sentAt: { lt: sentRowsCutoff(now) }, NOT: { kind: { startsWith: CHANNEL_INVITE_PREFIX } } },
  });
  return result.count;
}
