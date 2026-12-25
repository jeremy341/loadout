// Pure rules for the outbox: the messages the site wants the Slack bot to send. No database; every function has a bun test
// (outbox.test.ts). The database wrappers are in outbox-data.ts.
//
// API:
//   OUTBOX_TEXT_MAX = 600, OUTBOX_CLAIM_MAX = 20, OUTBOX_LEASE_MS = 120000 (a claimed item is hidden this long)
//   BACKOFF_MINUTES = [1, 5, 30]               the wait after the 1st, 2nd and 3rd failed try; a 4th failure is final
//   FINAL_CODES = ["user_not_found", "cannot_dm_bot"]
//   siteBase(env?) -> string                   NEXT_PUBLIC_LOADOUT_SITE_URL or SITE_BASE_URL, without a trailing slash
//   clipOutbox(text) -> string                 600 characters at most
//   clipReply(text) -> string                  a dashboard reply: a whole ticket message (4,000 characters) plus its author marker
//   checkHref(href, base) -> Check<string | null>    a site path (starting with a single "/") or a link under the site
//   failDecision(attempts, code, final) -> { status: "pending", delayMs } | { status: "failed" }
//                                              attempts counts this failure (1 for the first)
//   notificationText(title, body?) -> string
//   noticeKind(kind) -> string                 "notice:<kind>", the outbox kind for a site notification
//   ticketReplyKind(ticketId) -> string        "ticket-reply:<ticketId>"
//   ticketReplyDedupe(ticketId, messageId) -> string
//   messageIdFromDedupe(dedupeKey) -> string | null    the TicketMessage id of a ticket reply, or null
//   isDirectMessageKind(kind) -> boolean               true for every kind the bot sends as a DM (excludes thread replies, channel posts and retired rows)
//   dmLimitsOn(env?) -> boolean                        LOADOUT_BOT_DM_LIMITS is exactly "on"
//   dmWindows(slackId) -> DmWindow[]                   the three windows a direct message takes a slot in: all a minute, this person a minute, all a day
//   DM_RECIPIENT_PER_MINUTE = 5, DM_GLOBAL_PER_MINUTE = 60, DM_DAILY = 1000
//   ticketResolvedKind(ticketId) -> string                  "ticket-resolved:<ticketId>", the thread gets a resolved line
//   ticketResolvedDedupe(ticketId, closedAtMs) -> string    one item per resolve (the closing time is part of the key)
//   resolverText(slackId) -> string                         the resolver's Slack id, or "resolved" when it is not a person's id
//   ticketThreadSyncOn(env?) -> boolean                     LOADOUT_TICKET_THREAD_SYNC is exactly "on"
//   reviewDeskBase(env?) -> string | null                   https://<first LOADOUT_REVIEW_HOST>; checkHref also allows links under it
//   signedReply(slackId, body) -> string                    a dashboard reply with its author's marker, "[by:<slack id or helper>] ..."
//   OUTBOX_SENT_KEEP_MS = 7 days; sentRowsCutoff(now) -> Date    sent rows older than the cutoff are swept (outbox-data.ts)
import type { Check } from "./auth";
import { CHANNEL_INVITE_PREFIX } from "./channel-invites";
import { CHANNEL_POST_PREFIX } from "./channel-posts";
import { clipText, TICKET_TEXT_MAX } from "./tickets";

export const OUTBOX_TEXT_MAX = 600;
// Room for a reply's "[by:<Slack id>] " marker (signedReply) on top of the ticket message limit.
const OUTBOX_REPLY_MAX = TICKET_TEXT_MAX + 40;
export const OUTBOX_CLAIM_MAX = 20;
export const OUTBOX_LEASE_MS = 120_000;
export const BACKOFF_MINUTES = [1, 5, 30] as const;
export const FINAL_CODES = ["user_not_found", "cannot_dm_bot"] as const;
const HREF_MAX = 300;

export function siteBase(env: Record<string, string | undefined> = process.env): string {
  return (env.NEXT_PUBLIC_LOADOUT_SITE_URL ?? env.SITE_BASE_URL ?? "").replace(/\/+$/, "");
}

export function clipOutbox(text: string): string {
  return clipText(text, OUTBOX_TEXT_MAX);
}

export function clipReply(text: string): string {
  return clipText(text, OUTBOX_REPLY_MAX);
}

// The review desk is its own host, so a link to it is absolute. Null without LOADOUT_REVIEW_HOST (the first host when several).
export function reviewDeskBase(env: Record<string, string | undefined> = process.env): string | null {
  const host = (env.LOADOUT_REVIEW_HOST ?? "").split(",")[0]!.trim().toLowerCase();
  return /^[a-z0-9.-]+(:\d{1,5})?$/.test(host) ? `https://${host}` : null;
}

export function checkHref(href: string | null | undefined, base: string, deskBase: string | null = null): Check<string | null> {
  if (href === null || href === undefined || href === "") return { ok: true, value: null };
  if (href.length > HREF_MAX) return { ok: false, message: `href must be at most ${HREF_MAX} characters` };
  const onSite = href.startsWith("/") && !href.startsWith("//");
  const underBase = base !== "" && href.startsWith(`${base}/`);
  if (onSite || underBase || (deskBase !== null && href.startsWith(`${deskBase}/`))) return { ok: true, value: href };
  return { ok: false, message: "href must be a path on the site" };
}

// The first failure waits 1 minute, the second 5, the third 30. The fourth failure is final. A code in FINAL_CODES, or a bot
// that says so with `final`, ends the item at once.
export function failDecision(attempts: number, code: string, final: boolean): { status: "pending"; delayMs: number } | { status: "failed" } {
  const finalCode = (FINAL_CODES as readonly string[]).includes(code);
  if (final || finalCode || attempts > BACKOFF_MINUTES.length) return { status: "failed" };
  return { status: "pending", delayMs: BACKOFF_MINUTES[attempts - 1] * 60_000 };
}

export function notificationText(title: string, body?: string): string {
  return clipOutbox(body ? `${title}\n${body}` : title);
}

export function noticeKind(kind: string): string {
  return `notice:${kind}`;
}

export function ticketReplyKind(ticketId: string): string {
  return `ticket-reply:${ticketId}`;
}

export function ticketReplyDedupe(ticketId: string, messageId: string): string {
  return `ticket-reply:${ticketId}:${messageId}`;
}

export function messageIdFromDedupe(dedupeKey: string): string | null {
  const match = /^ticket-reply:[^:]+:(.+)$/.exec(dedupeKey);
  return match ? match[1] : null;
}

// A dashboard reply carries its author's Slack id as a leading marker, which the bot turns into a mention (modules/notices/outbox.ts).
export function signedReply(authorSlackId: string | null | undefined, body: string): string {
  const author = authorSlackId && PERSON_ID.test(authorSlackId) ? authorSlackId : "helper";
  return `[by:${author}] ${body}`;
}

export function ticketResolvedKind(ticketId: string): string {
  return `ticket-resolved:${ticketId}`;
}

export function ticketResolvedDedupe(ticketId: string, closedAtMs: number): string {
  return `ticket-resolved:${ticketId}:${closedAtMs}`;
}

const PERSON_ID = /^[UW][A-Z0-9]{8,20}$/;

// The bot names the resolver in the thread. Anything that is not a person's Slack id (a sample id, an empty one) reads "resolved".
export function resolverText(slackId: string): string {
  return PERSON_ID.test(slackId) ? slackId : "resolved";
}

export function ticketThreadSyncOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_TICKET_THREAD_SYNC === "on";
}

// Direct message limits (the relay). Off unless LOADOUT_BOT_DM_LIMITS is exactly "on". A message over a limit waits in the outbox
// until its window resets; it is never dropped or failed for the limit.
export const DM_RECIPIENT_PER_MINUTE = 5;
export const DM_GLOBAL_PER_MINUTE = 60;
export const DM_DAILY = 1000;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
export const OUTBOX_SENT_KEEP_MS = 7 * DAY_MS;

export function sentRowsCutoff(now: Date): Date {
  return new Date(now.getTime() - OUTBOX_SENT_KEEP_MS);
}

export type DmWindow = { key: string; limit: number; windowMs: number };

// The kinds the bot does not send as a direct message: a thread reply, a resolved line, a channel post and a channel invite.
const NON_DM_PREFIXES: readonly string[] = ["ticket-reply:", "ticket-resolved:", CHANNEL_POST_PREFIX, CHANNEL_INVITE_PREFIX];

// The bot routes a ticket reply and a resolved line to the ticket's thread, a channel post to
// its channel and an invite to its invite call. Every other kind is a direct message.
export function isDirectMessageKind(kind: string): boolean {
  // Historical community posts are claimed without spending a DM slot so the bot can reject them.
  return kind !== "announcement" && !NON_DM_PREFIXES.some((prefix) => kind.startsWith(prefix));
}

export function dmLimitsOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_BOT_DM_LIMITS === "on";
}

// In the order they are checked: everything in a minute, this recipient in a minute, everything in a day.
export function dmWindows(slackId: string): DmWindow[] {
  return [
    { key: "outbox-dm:all:minute", limit: DM_GLOBAL_PER_MINUTE, windowMs: MINUTE_MS },
    { key: `outbox-dm:to:${slackId}:minute`, limit: DM_RECIPIENT_PER_MINUTE, windowMs: MINUTE_MS },
    { key: "outbox-dm:all:day", limit: DM_DAILY, windowMs: DAY_MS },
  ];
}
