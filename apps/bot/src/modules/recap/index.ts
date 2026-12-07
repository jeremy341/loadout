// Channel recap (W2.5). A message that starts with the bot's name and "recap", in a channel listed in RECAP_CHANNEL_IDS, gets a
// private summary of the recent messages. Off until a channel is listed. Nothing is stored: the messages are read, screened,
// labelled and sent to the model for that one request, and the summary is only ever sent privately (an ephemeral message, or a
// direct message if Slack refuses the ephemeral one).
// API: createRecapModule({ safeguard, screen?, filter?, now? }) -> BotModule. The default export does nothing: the recap needs the
//      safeguard, which wiring.ts supplies when it builds the module.
import type { App } from "@slack/bolt";
import { isOwnMessage } from "../../contracts/identity";
import { createWindowLimiter, type WindowLimiter } from "../../limits";
import type { BotModule, Ctx } from "../../types";
import type { FilterReply, Safeguard, Screen } from "../../contracts/safety";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import { escapeText, type SafeText } from "../../slack/egress";
import { createScreen } from "../safety/safeguard";
import { filterReply } from "../safety/filter";
import { createSeen } from "../safety/screening";
import { isRecapRequest, parseRecapWindow, RECAP_COOLDOWN_MS, RECAP_DEFAULT_WINDOW, recapRest, type RecapEvent, type RecapRequest } from "./command";
import type { HistoryClient } from "./read";
import { runRecap, type RecapEnv } from "./run";

export type RecapOptions = { safeguard: Safeguard; screen?: Screen; filter?: FilterReply; now?: () => number };
type MessageEvent = RecapEvent & { ts: string; thread_ts?: string };

const hintFor = (botName: string): string =>
  `Ask for a recap with ${botName}:recap 30m, ${botName}:recap 2h, ${botName}:recap 1d or ${botName}:recap today. The timeframe runs from five minutes to seven days.`;

// A thread reply recaps its thread. The thread root (or a message that is not in a thread) recaps the channel.
function threadOf(event: MessageEvent): { threadTs: string } | Record<string, never> {
  return event.thread_ts && event.thread_ts !== event.ts ? { threadTs: event.thread_ts } : {};
}

// Private by construction: an ephemeral message, and a direct message when Slack will not take the ephemeral one. Never a post.
async function replyPrivately(web: SlackWeb, ctx: Ctx, request: RecapRequest, text: SafeText): Promise<void> {
  const sent = await web.ephemeral({ channel: request.channel, user: request.user, text });
  if (!sent.ok) await ctx.dm(request.user, text);
}

function createEnv(app: App, ctx: Ctx, options: RecapOptions): RecapEnv {
  const web = getSlackWeb(app.client, ctx.log);
  const limiter: WindowLimiter = createWindowLimiter({ limit: 1, windowMs: RECAP_COOLDOWN_MS });
  return {
    ctx,
    client: app.client as unknown as HistoryClient,
    names: async (userId) => {
      const found = await web.userInfo(userId);
      return found.ok ? found.value.name : null;
    },
    screen: options.screen ?? createScreen(),
    safeguard: options.safeguard,
    seen: createSeen(),
    filter: options.filter ?? filterReply,
    reply: (request, text) => replyPrivately(web, ctx, request, text),
    limiter,
    now: options.now ?? (() => ctx.now().getTime()),
  };
}

// A request is answered in the background so Slack gets its acknowledgement at once. A timeframe it cannot read gets the hint.
function handleEvent(env: RecapEnv, ctx: Ctx, event: MessageEvent): void {
  // The bot never reads its own posts, even one that starts with the trigger.
  if (isOwnMessage(event, { userId: ctx.botUserId, botId: ctx.botId }) || !isRecapRequest(event, ctx.config)) return;
  const parsed = parseRecapWindow(recapRest(event.text ?? "", ctx.config.botName) ?? "");
  const request: RecapRequest = {
    channel: event.channel,
    user: event.user ?? "",
    ts: event.ts,
    ...threadOf(event),
    window: parsed.ok ? parsed.window : RECAP_DEFAULT_WINDOW,
  };
  const work = parsed.ok ? runRecap(env, request) : env.reply(request, escapeText(hintFor(ctx.config.botName)));
  void work.catch(() => ctx.log.warn("recap.failed"));
}

export function createRecapModule(options: RecapOptions): BotModule {
  return {
    name: "recap",
    register(app, ctx) {
      if (ctx.config.recapChannelIds.length === 0) return;
      const env = createEnv(app, ctx, options);
      app.event("message", async ({ event }) => {
        handleEvent(env, ctx, event as unknown as MessageEvent);
      });
    },
  };
}

// Loaded by path alone this does nothing: the recap needs the safeguard, which wiring.ts supplies when it builds the module.
const mod: BotModule = { name: "recap", register() {} };
export default mod;
