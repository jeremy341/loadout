// Daily channel summary (W2.6). In a listed channel, "<botname>:compact" gives a summary of today so far, and "<botname>:yesterday" gives
// yesterday's stored summary (made and stored now if there is none). Both are posted in the thread of the request and never stored, except
// the yesterday summary. A bot admin can delete stored summaries with "<botname>:compact delete <YYYY-MM-DD>" or "... delete all". A daily job
// stores each listed channel's previous day at 00:05 in Berlin, and posts nothing. Off until SUMMARY_CHANNEL_IDS is set. One request per
// channel per ten minutes. Refusals and errors are private.
// API: createSummaryModule({ safeguard, screen?, filter?, now?, timers? }) -> BotModule. The default export does nothing: the module needs the
//      safeguard, which wiring.ts supplies when it builds the module.
import type { App } from "@slack/bolt";
import { recordStaffAction, reasonOf } from "../../audit";
import { isOwnMessage } from "../../contracts/identity";
import type { FilterReply, Safeguard, Screen } from "../../contracts/safety";
import { createWindowLimiter, type WindowLimiter } from "../../limits";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import { escapeText, type SafeText } from "../../slack/egress";
import type { BotModule, Ctx, DailySummary, TimeoutScheduler } from "../../types";
import { createSeen } from "../safety/screening";
import { createScreen } from "../safety/safeguard";
import { filterReply } from "../safety/filter";
import { isQuietChannel } from "../../silence";
import { addDays, berlinDayOf, dayStartMs, dayWindow, parseSummaryCommand, summaryRequestOf, SUMMARY_COOLDOWN_MS, type SummaryEvent, type SummaryRequest } from "./command";
import { createDailyJob, type DailyEnv, type DailyJobOptions } from "./daily";
import { composeSummary, deletedText, deleteFailedText, failureText, hintText, REPLY_BUSY, REPLY_COOLDOWN, REPLY_NOT_ADMIN, REPLY_READ_FAILED, REPLY_SAVE_FAILED, REPLY_UNAVAILABLE, STORED_NOTE, todayNote } from "./replies";
import type { HistoryClient } from "./reader";
import { draftSummary } from "./run";

// scheduled: false leaves the daily run and its startup catch-up off. Production never sets it; a test of the requests alone does.
export type SummaryOptions = { safeguard: Safeguard; screen?: Screen; filter?: FilterReply; now?: () => number; timers?: TimeoutScheduler; scheduled?: boolean };
type MessageEvent = SummaryEvent & { ts: string; thread_ts?: string };

type Env = {
  ctx: Ctx;
  web: SlackWeb;
  // The job's environment is the request's too: it has the model, the read and the store, and no Slack send.
  daily: DailyEnv;
  limiter: WindowLimiter;
  inFlight: Set<string>;
  timers: TimeoutScheduler;
  now(): number;
};

const realTimers: TimeoutScheduler = {
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

function createEnv(app: App, ctx: Ctx, options: SummaryOptions): Env {
  const web = getSlackWeb(app.client, ctx.log);
  const daily: DailyEnv = {
    ai: ctx.ai,
    botUserId: ctx.botUserId,
    botName: ctx.config.botName,
    siteBaseUrl: ctx.config.siteBaseUrl,
    log: ctx.log,
    site: ctx.site,
    client: app.client as unknown as HistoryClient,
    names: async (userId) => {
      const found = await web.userInfo(userId);
      if (!found.ok) throw new Error("user_info_unavailable");
      return found.value.name || null;
    },
    screen: options.screen ?? createScreen(),
    safeguard: options.safeguard,
    seen: createSeen(),
    filter: options.filter ?? filterReply,
  };
  return {
    ctx,
    web,
    daily,
    limiter: createWindowLimiter({ limit: 1, windowMs: SUMMARY_COOLDOWN_MS }),
    inFlight: new Set(),
    timers: options.timers ?? realTimers,
    now: options.now ?? (() => ctx.now().getTime()),
  };
}

// Private by construction, as recap's replies are: an ephemeral message, and a direct message when Slack will not take the ephemeral one.
async function replyPrivately(env: Env, event: MessageEvent, text: string): Promise<void> {
  const safe = escapeText(text);
  const sent = await env.web.ephemeral({ channel: event.channel, user: event.user ?? "", text: safe });
  if (!sent.ok) await env.ctx.dm(event.user ?? "", safe);
}

// A summary is posted in the thread the request is in, or under the request when it is not in a thread already.
const threadOf = (event: MessageEvent): string => event.thread_ts ?? event.ts;

async function postInThread(env: Env, event: MessageEvent, text: SafeText): Promise<void> {
  await env.ctx.say({ channel: event.channel, threadTs: threadOf(event), text });
}

// Only a request that the model can serve, and that the channel's one-per-ten-minutes allowance covers, gets to run. The allowance is taken
// before any await, so two requests at once cannot both take it.
async function gated(env: Env, event: MessageEvent, work: () => Promise<void>): Promise<void> {
  if (!env.ctx.ai.enabled()) return replyPrivately(env, event, REPLY_UNAVAILABLE);
  if (!env.limiter.take(event.channel, env.now())) return replyPrivately(env, event, REPLY_COOLDOWN);
  return work();
}

async function today(env: Env, event: MessageEvent): Promise<void> {
  const now = env.now();
  const outcome = await draftSummary(env.daily, { channel: event.channel, oldestMs: dayStartMs(berlinDayOf(now)), latestMs: now, skipTs: event.ts });
  if (!outcome.ok) return replyPrivately(env, event, failureText(outcome.reason));
  return postInThread(env, event, composeSummary("Summary of today so far", outcome.draft.bullets, todayNote(outcome.draft)));
}

// A stored summary is read back with no model call. A missing one is made, stored, and posted; a failed store posts nothing.
async function yesterday(env: Env, event: MessageEvent): Promise<void> {
  const day = addDays(berlinDayOf(env.now()), -1);
  let stored: DailySummary | null;
  try {
    stored = await env.ctx.site.summary(event.channel, day);
  } catch {
    return replyPrivately(env, event, REPLY_READ_FAILED);
  }
  if (stored) return postInThread(env, event, composeSummary(`Summary of ${day}`, stored.bullets, STORED_NOTE));
  return makeYesterday(env, event, day);
}

async function makeYesterday(env: Env, event: MessageEvent, day: string): Promise<void> {
  const key = `${event.channel}|${day}`;
  if (env.inFlight.has(key)) return replyPrivately(env, event, REPLY_BUSY);
  env.inFlight.add(key);
  try {
    const outcome = await draftSummary(env.daily, { channel: event.channel, ...dayWindow(day) });
    if (!outcome.ok) return replyPrivately(env, event, failureText(outcome.reason));
    return await storeAndPost(env, event, day, outcome.draft.bullets);
  } finally {
    env.inFlight.delete(key);
  }
}

async function storeAndPost(env: Env, event: MessageEvent, day: string, bullets: string[]): Promise<void> {
  try {
    await env.ctx.site.putSummary(event.channel, day, bullets);
  } catch {
    return replyPrivately(env, event, REPLY_SAVE_FAILED);
  }
  return postInThread(env, event, composeSummary(`Summary of ${day}`, bullets, STORED_NOTE));
}

// Only a bot admin may delete, and the platform checks its own admin list as well. Every refusal and failure is audited; a success is
// audited by the platform. A person who is not an admin is told a channel summary is not theirs to delete.
async function deleteSummaries(env: Env, event: MessageEvent, day: string | null): Promise<void> {
  const actor = event.user ?? "";
  if (!env.ctx.isAdmin(actor)) {
    await audit(env, actor, "denied", "not_admin");
    return replyPrivately(env, event, REPLY_NOT_ADMIN);
  }
  try {
    const { removed } = await env.ctx.site.deleteSummaries(actor, event.channel, day ?? undefined);
    return replyPrivately(env, event, deletedText(removed, day));
  } catch (err) {
    const code = reasonOf(err);
    await audit(env, actor, code === "forbidden" || code === "admin_list_not_configured" ? "denied" : "error", code);
    return replyPrivately(env, event, deleteFailedText(code));
  }
}

async function audit(env: Env, actor: string, result: "denied" | "error", reason: string): Promise<void> {
  await recordStaffAction(env.ctx.site, env.ctx.log, { actorSlackId: actor, actorKind: "staff", action: "summaries_deleted", result, reason });
}

async function handleRequest(env: Env, event: MessageEvent, request: SummaryRequest): Promise<void> {
  const command = parseSummaryCommand(request.word, request.rest);
  switch (command.kind) {
    case "hint":
      return replyPrivately(env, event, hintText(env.ctx.config.botName));
    case "delete":
      return deleteSummaries(env, event, command.day);
    case "delete_all":
      return deleteSummaries(env, event, null);
    case "today":
      return gated(env, event, () => today(env, event));
    case "yesterday":
      return gated(env, event, () => yesterday(env, event));
  }
}

// Own posts are never read. A request is read only from a person in a listed channel (see summaryRequestOf).
async function onMessage(env: Env, event: MessageEvent): Promise<void> {
  if (isOwnMessage(event, { userId: env.ctx.botUserId, botId: env.ctx.botId })) return;
  const request = summaryRequestOf(event, env.ctx.config);
  if (request) await handleRequest(env, event, request);
}

function jobOptions(env: Env, channels: readonly string[]): DailyJobOptions {
  return { env: env.daily, channels, inFlight: env.inFlight, timers: env.timers, now: env.now };
}

export function createSummaryModule(options: SummaryOptions): BotModule {
  return {
    name: "summary",
    register(app, ctx) {
      if (ctx.config.summaryChannelIds.length === 0) return;
      const env = createEnv(app, ctx, options);
      app.event("message", async ({ event }) => {
        await onMessage(env, event as unknown as MessageEvent).catch(() => ctx.log.warn("summary.message_failed"));
      });
      // A silenced or review channel is left out of the daily run too: its stored summary could never be read back there, so no model call is spent on it.
      const channels = ctx.config.summaryChannelIds.filter((channel) => !isQuietChannel(channel, ctx.config));
      if (options.scheduled !== false) createDailyJob(jobOptions(env, channels)).start();
    },
  };
}

// Loaded by path alone this does nothing: the module needs the safeguard, which wiring.ts supplies when it builds the module.
const mod: BotModule = { name: "summary", register() {} };
export default mod;
