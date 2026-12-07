import { isOwnMessage } from "../../contracts/identity";
import type { Safeguard, Screen } from "../../contracts/safety";
import { isReviewChannel } from "../../silence";
import type { BotModule, Ctx } from "../../types";
import { isAddressed, isMentioned } from "./addressing";
import { createScreen } from "./safeguard";
import { createSeen, screenContext, type ScreeningDeps } from "./screening";

type Incoming = { channel: string; channel_type?: string; ts: string; thread_ts?: string; user?: string; text?: string; bot_id?: string; subtype?: string };

function addressed(ctx: Ctx, event: Incoming, text: string): boolean {
  if (isReviewChannel(event.channel, ctx.config)) return isMentioned(text, ctx.botUserId);
  return isAddressed(text, ctx.config.triggerWords, ctx.botUserId);
}

function shouldScreen(ctx: Ctx, event: Incoming, named: boolean): boolean {
  if (named || event.channel_type === "im") return true;
  return ctx.config.safeguardChannelIds.includes(event.channel);
}

function personMessage(ctx: Ctx, event: Incoming): event is Incoming & { user: string; text: string } {
  if (!event.user || !event.text?.trim()) return false;
  if (event.subtype) return false;
  return !isOwnMessage(event, { userId: ctx.botUserId, botId: ctx.botId });
}

async function screenIncoming(ctx: Ctx, event: Incoming, deps: ScreeningDeps): Promise<string | undefined> {
  if (!personMessage(ctx, event)) return;
  const { channel, ts, user, text } = event;

  const named = addressed(ctx, event, text);
  if (!shouldScreen(ctx, event, named)) return;
  const dm = event.channel_type === "im";
  const result = deps.screen(text);
  if (result.hit) {
    await deps.safeguard?.handle({ userId: user, channelId: channel, messageTs: ts, dm, kind: result.kind });
    return;
  }
  if (named && !dm) return event.thread_ts;
}

export function createSafetyModule(options: { screen?: Screen; safeguard?: Safeguard } = {}): BotModule {
  return {
    name: "safety",
    register(app, ctx) {
      const deps = { screen: options.screen ?? createScreen(), safeguard: options.safeguard, seen: createSeen() };
      app.event("message", async ({ event: raw }) => {
        const event = raw as Incoming;
        const threadTs = await screenIncoming(ctx, event, deps);
        if (!threadTs) return;
        try {
          const history = await app.client.conversations.replies({ channel: event.channel, ts: threadTs, limit: 10 });
          const earlier = (history.messages ?? []).filter((line) => line.ts !== event.ts);
          await screenContext(earlier, { ...deps, channel: event.channel, botUserId: ctx.botUserId });
        } catch {
          ctx.log.warn("safeguard.context_failed");
        }
      });
    },
  };
}

export default createSafetyModule();
