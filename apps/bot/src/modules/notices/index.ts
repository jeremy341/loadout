// Delivers site outbox items and responds privately to fulfiller order-alert commands.
// API: createNoticesModule({ emoji }) -> BotModule { name: "notices", register(app, ctx) }. The default export does nothing: the
//      production wiring builds the module with the emoji names, as it does the other modules that need configuration.
import { getSlackWeb } from "../../slack/app";
import { escapeText, type SafeText } from "../../slack/egress";
import type { BotModule, Ctx } from "../../types";
import type { EmojiNames } from "../desk/resolve-slack";
import { ordersReply, parseOrdersCommand } from "./orders";
import { createOutboxPoller, OUTBOX_DRAIN_MS } from "./outbox";
import { onShutdown } from "../../shutdown";

type DmEvent = { channel: string; channel_type?: string; subtype?: string; bot_id?: string; user?: string; text?: string };
type PersonDm = DmEvent & { user: string };

// Only plain DMs from people. Bot messages, edits and channel posts are ignored.
function isPersonDm(e: DmEvent): e is PersonDm {
  if (e.channel_type !== "im" || e.subtype) return false;
  return !e.bot_id && Boolean(e.user);
}

// The private reply to a person's direct message, or null when the words are not the notices module's. Exported for the tests.
export async function dmReply(ctx: Ctx, e: PersonDm): Promise<SafeText | null> {
  const text = e.text ?? "";
  const command = parseOrdersCommand(text);
  if (command) return escapeText(await ordersReply(ctx.site, e.user, command));
  return null;
}

export function createNoticesModule(options: { emoji: EmojiNames }): BotModule {
  return {
    name: "notices",
    register(app, ctx) {
      const poller = createOutboxPoller({
        ctx,
        web: getSlackWeb(app.client, ctx.log),
        emoji: options.emoji,
        random: Math.random,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      });
      poller.start();
      onShutdown(() => poller.drain(OUTBOX_DRAIN_MS));

      app.event("message", async ({ event }) => {
        const e = event as unknown as DmEvent;
        if (!isPersonDm(e)) return;
        const reply = await dmReply(ctx, e);
        if (reply !== null) await ctx.say({ channel: e.channel, text: reply });
      });
    },
  };
}

// Loaded by path alone this does nothing: the production wiring builds the module with its emoji names.
const mod: BotModule = { name: "notices", register() {} };
export default mod;
