// Outbox delivery. The site decides what to send; this module polls, delivers and acknowledges.
// API: routeItem(item), composeText(text, href, siteBaseUrl), deliverItem(item, deps), createOutboxPoller(opts).
// Why: routing and text composition are pure and tested. The poller never overlaps: the next poll is scheduled only
// after the current one finishes, with 0 to 5 seconds of jitter so several bot instances do not poll in lockstep.
// Delivery is at least once: once Slack has accepted a message, only the ack is retried (ACK_RETRY_DELAYS_MS) and the item is never
// failed, because a failed item is sent again. If every ack attempt fails, the row stays leased on the site and comes back after the
// lease, so a crash or a long site outage between post and ack can still repeat a message.
// Kinds: ticket-reply:* (a ticket thread), channel-post:* (a channel), ticket-resolved:<ticketId> (the Slack side of a
// resolve the site has already recorded), channel-invite:main or channel-invite:review (an invite, W3.7). Anything else is a DM.
// A malformed item of one of the new families fails final as bad_item and is never sent as a DM.
import type { SlackWeb } from "../../slack/app";
import { joinSafe, mention, mrkdwn, safeLink, userText, type SafeText } from "../../slack/egress";
import { resolvedNote } from "../desk/copy";
import { TICKET_TEXT_MAX } from "../desk/intake";
import { postResolved, swapTicketReaction, type EmojiNames } from "../desk/resolve-slack";
import type { Ctx, OutboxItem, SiteClient } from "../../types";

export const POLL_INTERVAL_MS = 30_000;
export const POLL_JITTER_MS = 5_000;
export const MAX_NOTICE_TEXT = 600;
// Waits before the second and third ack attempt. The site's ack is idempotent, so a repeat is safe.
export const ACK_RETRY_DELAYS_MS: readonly number[] = [500, 2_000];
const CHANNEL_ID = /^[CG][A-Z0-9]{8,20}$/;
const USER_ID = /^[UW][A-Z0-9]{8,20}$/;
const TICKET_ID = /^[A-Za-z0-9_-]{1,100}$/;
// A Slack message timestamp, such as 1700000000.000100.
const MESSAGE_TS = /^\d{1,12}\.\d{1,9}$/;
// The only form the site takes with an ack; anything else would get the ack refused and the message posted again.
const ACK_TS = /^\d{10}\.\d{6}$/;
const RESOLVED_KIND = "ticket-resolved";
const INVITE_KIND = "channel-invite";
// Invite refusals that can never succeed, so they are not retried. Any other failure is retried.
const INVITE_PERMANENT = new Set(["user_not_found", "user_is_restricted", "cant_invite_self", "missing_scope", "not_in_channel", "channel_not_found"]);

export type Route =
  | { type: "dm" }
  | { type: "thread"; channel: string; threadTs: string | null }
  | { type: "retired" }
  | { type: "channel"; channel: string }
  | { type: "ticket-resolved"; ticketId: string }
  | { type: "invite"; target: string };

// True for the family name by itself and for the name followed by a colon. "channel-invite" and "channel-invite:" both count, so a
// malformed item is caught here rather than falling through to a DM.
function isFamily(kind: string, family: string): boolean {
  return kind === family || kind.startsWith(`${family}:`);
}

// ticket-reply items are posted into a ticket thread: slackId holds the channel, href the thread's message ts.
// Channel-post items go to the channel named in slackId. ticket-resolved and
// channel-invite items take their id (or target) from the kind. Everything else is a DM.
export function routeItem(item: Pick<OutboxItem, "kind" | "slackId" | "href">): Route {
  if (item.kind.startsWith("ticket-reply:")) return { type: "thread", channel: item.slackId, threadTs: item.href };
  // Fail retired rows permanently, even if a historical row has a valid DM recipient.
  if (item.kind === "announcement") return { type: "retired" };
  if (item.kind.startsWith("channel-post:")) return { type: "channel", channel: item.slackId };
  if (isFamily(item.kind, RESOLVED_KIND)) return { type: "ticket-resolved", ticketId: item.kind.slice(RESOLVED_KIND.length + 1) };
  if (isFamily(item.kind, INVITE_KIND)) return { type: "invite", target: item.kind.slice(INVITE_KIND.length + 1) };
  return { type: "dm" };
}

// A link that starts with "/" is a site path, so it gets the site's base URL. The text comes from the site, so it is
// escaped and cut to MAX_NOTICE_TEXT; the link is shown only when it is a plain https address.
export function composeText(text: string, href: string | null, siteBaseUrl: string, options: { defangDomains?: boolean } = {}): SafeText {
  const body = userText(text, { max: MAX_NOTICE_TEXT, ...options });
  if (!href) return body;
  const link = href.startsWith("/") ? `${siteBaseUrl.replace(/\/+$/, "")}${href}` : href;
  return joinSafe([body, safeLink(link)]);
}

// web is the shared Slack helper (the resolve and invite kinds need it); emoji names the reactions on a resolved question.
export type DeliverDeps = {
  ctx: Ctx;
  site: Pick<SiteClient, "ackOutbox" | "failOutbox" | "getTicket">;
  web: SlackWeb;
  emoji: EmojiNames;
  // Waits between ack attempts; tests pass one that returns at once.
  sleep?: (ms: number) => Promise<void>;
};

// Thrown when Slack accepted the message but the site never confirmed the ack. The poller must not fail the item for a resend.
export class AckFailedError extends Error {
  constructor() {
    super("outbox ack failed after a successful delivery");
    this.name = "AckFailedError";
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Outcome = "sent" | "failed";

async function failItem({ site }: DeliverDeps, item: OutboxItem, code: string, final: boolean): Promise<Outcome> {
  await site.failOutbox(item.id, code, final);
  return "failed";
}

async function ackItem({ site, sleep = wait }: DeliverDeps, item: OutboxItem, slackTs?: string): Promise<Outcome> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await site.ackOutbox(item.id, slackTs);
      return "sent";
    } catch {
      const delay = ACK_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) throw new AckFailedError();
      await sleep(delay);
    }
  }
}

// Preserve Slack's code and finality so the site applies the right retry decision.
function settlePost(deps: DeliverDeps, item: OutboxItem, posted: Awaited<ReturnType<SlackWeb["post"]>>): Promise<Outcome> {
  return posted.ok ? ackItem(deps, item) : failItem(deps, item, posted.code, posted.final);
}

// A dashboard reply starts with "[by:<Slack id>]" (the site's signedReply). The first marker is the site's own, so words typed after it
// cannot name somebody else. A reply is posted whole, up to a ticket message's limit: Slack takes far more than that in one message.
function replyText(text: string): SafeText {
  const signed = /^\[by:([A-Za-z0-9]{1,30})\] /.exec(text);
  if (!signed) return userText(text, { max: TICKET_TEXT_MAX });
  const body = userText(text.slice(signed[0].length), { max: TICKET_TEXT_MAX });
  return USER_ID.test(signed[1]!) ? mrkdwn`${mention(signed[1]!)}: ${body}` : mrkdwn`A helper: ${body}`;
}

async function deliverToThread(item: OutboxItem, route: { channel: string; threadTs: string | null }, deps: DeliverDeps): Promise<Outcome> {
  if (!route.threadTs) return failItem(deps, item, "bad_item", true);
  const posted = await deps.web.post({ channel: route.channel, text: replyText(item.text), threadTs: route.threadTs });
  if (!posted.ok) return settlePost(deps, item, posted);
  return ackItem(deps, item, ACK_TS.test(posted.value.ts) ? posted.value.ts : undefined);
}

// A post into the channel the site named. Its words can come from outside (a commit message, a project title), so bare domains are
// broken as well. The link, when there is one, is a site path.
async function deliverChannelPost(item: OutboxItem, channel: string, deps: DeliverDeps): Promise<Outcome> {
  if (!CHANNEL_ID.test(channel)) return failItem(deps, item, "bad_item", true);
  const text = composeText(item.text, item.href, deps.ctx.config.siteBaseUrl, { defangDomains: true });
  return settlePost(deps, item, await deps.web.post({ channel, text }));
}

async function deliverDm(item: OutboxItem, deps: DeliverDeps): Promise<Outcome> {
  const res = await deps.ctx.dm(item.slackId, composeText(item.text, item.href, deps.ctx.config.siteBaseUrl));
  return res.ok ? ackItem(deps, item) : failItem(deps, item, res.code, res.final);
}

// A ticket the site has already resolved: only the Slack side is done here (the reaction and the resolved note with Reopen). A ticket
// that has been reopened since is acknowledged and left alone. A ticket that does not exist fails final.
async function deliverTicketResolved(item: OutboxItem, ticketId: string, deps: DeliverDeps): Promise<Outcome> {
  if (!TICKET_ID.test(ticketId) || !CHANNEL_ID.test(item.slackId) || !MESSAGE_TS.test(item.href ?? "")) return failItem(deps, item, "bad_item", true);
  const ticket = await deps.site.getTicket(ticketId);
  if (!ticket) return failItem(deps, item, "not_found", true);
  if (ticket.status === "open") return ackItem(deps, item);
  if (ticket.channelId !== item.slackId || ticket.messageTs !== item.href) return failItem(deps, item, "bad_item", true);
  await swapTicketReaction(deps, ticket.channelId, ticket.messageTs, "resolved");
  const posted = await postResolved(deps.web, ticket, resolvedNote(item.text));
  return posted.ok ? ackItem(deps, item) : failItem(deps, item, posted.code, posted.final);
}

// An invite to the main or the review channel. The item's text is never posted: the invite is the whole action.
async function deliverInvite(item: OutboxItem, target: string, deps: DeliverDeps): Promise<Outcome> {
  if (!USER_ID.test(item.slackId) || (target !== "main" && target !== "review")) return failItem(deps, item, "bad_item", true);
  const { config } = deps.ctx;
  const channel = target === "main" ? config.inviteMainChannelId : config.reviewChannelId;
  if (!channel) return failItem(deps, item, "no_channel", true);
  const invited = await deps.web.invite(channel, item.slackId);
  if (invited.ok) return ackItem(deps, item);
  return failItem(deps, item, invited.code, INVITE_PERMANENT.has(invited.code));
}

// Delivers one item and acknowledges or fails it. Returns the outcome, which is also what the tests assert on.
export async function deliverItem(item: OutboxItem, deps: DeliverDeps): Promise<Outcome> {
  const route = routeItem(item);
  if (route.type === "thread") return deliverToThread(item, route, deps);
  if (route.type === "retired") return failItem(deps, item, "unsupported_kind", true);
  if (route.type === "channel") return deliverChannelPost(item, route.channel, deps);
  if (route.type === "ticket-resolved") return deliverTicketResolved(item, route.ticketId, deps);
  if (route.type === "invite") return deliverInvite(item, route.target, deps);
  return deliverDm(item, deps);
}

// drain(boundMs): stops polling, lets the item in flight finish (its post and ack) without starting another, and gives up after the bound.
export type Poller = { tick(): Promise<void>; start(): void; stop(): void; drain(boundMs: number): Promise<void> };

// How long a shutdown waits for the item in flight. A process manager's kill timeout must be longer than this.
export const OUTBOX_DRAIN_MS = 4_000;

export function createOutboxPoller(opts: {
  ctx: Ctx;
  web: SlackWeb;
  emoji: EmojiNames;
  random: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
}): Poller {
  const { ctx } = opts;
  let running = false;
  let stopped = false;
  let handle: unknown = null;
  let current: Promise<void> | null = null;

  // Never throws: a bad item or a failed fetch is logged and the next poll still happens.
  const tick = (): Promise<void> => {
    if (running) return Promise.resolve();
    running = true;
    current = runTick().finally(() => {
      running = false;
      current = null;
    });
    return current;
  };

  const runTick = async (): Promise<void> => {
    let items: OutboxItem[];
    try {
      items = await ctx.site.outbox();
    } catch {
      ctx.log.warn("outbox.fetch_failed");
      return;
    }
    for (const item of items) {
      // Stopping: the item in flight finishes, no new one starts.
      if (stopped) break;
      try {
        await deliverItem(item, { ctx, site: ctx.site, web: opts.web, emoji: opts.emoji, sleep: opts.sleep });
      } catch (error) {
        const kind = typeof item?.kind === "string" ? item.kind : "unknown";
        if (error instanceof AckFailedError) {
          // Delivered but unconfirmed: failing it would send it again. The site lease brings it back if the ack truly never landed.
          ctx.log.warn("outbox.ack_failed", { kind });
          continue;
        }
        ctx.log.warn("outbox.item_failed", { kind });
        if (typeof item?.id !== "string") continue;
        await ctx.site.failOutbox(item.id, "exception", false).catch(() => ctx.log.warn("outbox.fail_failed"));
      }
    }
  };

  const schedule = (): void => {
    if (stopped) return;
    const delay = POLL_INTERVAL_MS + Math.floor(opts.random() * POLL_JITTER_MS);
    handle = opts.setTimer(() => {
      // finally, so a rejected tick can never stop the poller.
      void tick().finally(schedule);
    }, delay);
  };

  const stop = (): void => {
    stopped = true;
    if (handle !== null) opts.clearTimer(handle);
  };

  return {
    tick,
    start() {
      stopped = false;
      schedule();
    },
    stop,
    async drain(boundMs) {
      stop();
      const inFlight = current;
      if (!inFlight) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), boundMs);
      });
      const result = await Promise.race([inFlight.then(() => "done" as const), timedOut]);
      clearTimeout(timer);
      if (result === "timeout") ctx.log.warn("outbox.drain_timeout", { boundMs });
    },
  };
}
