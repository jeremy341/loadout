// Welcome direct message (spec W1.4). When someone joins the welcome channel, the bot DMs them once after a short settle.
// The record of who was welcomed is in memory only: nothing is stored, and a restart forgets it.
// API: createWelcome(deps) -> { onJoin(event) } (never rejects); the DM never goes to the channel as a fallback.
//      default BotModule { name: "welcome", register(app, ctx) }, which registers nothing unless WELCOME_ENABLED is set.
import type { App } from "@slack/bolt";
import { createWindowLimiter } from "../../limits";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import type { BotModule, Ctx, Logger } from "../../types";
import { WELCOME_RETRY_AFTER_FAILURE_MS, WELCOME_SETTLE_MS, WELCOMES_PER_MINUTE, welcomeText } from "./rules";

export type WelcomeDeps = {
  channelId: string;
  helpChannelId: string;
  web: Pick<SlackWeb, "userInfo">;
  dm: Ctx["dm"];
  log: Logger;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export type JoinEvent = { user?: string; channel?: string };
type Mark = { state: "pending" } | { state: "done" } | { state: "failed"; at: number };

export function createWelcome(deps: WelcomeDeps) {
  const marks = new Map<string, Mark>();
  const limiter = createWindowLimiter({ limit: WELCOMES_PER_MINUTE, windowMs: 60_000 });
  const text = welcomeText(deps.helpChannelId);

  // Decides at once, before any await, so two joins in a row cannot both get past it.
  const claim = (user: string): boolean => {
    const mark = marks.get(user);
    const retryDue = mark?.state === "failed" && deps.now() - mark.at >= WELCOME_RETRY_AFTER_FAILURE_MS;
    if (mark && !retryDue) return false;
    marks.set(user, { state: "pending" });
    return true;
  };

  async function welcome(user: string): Promise<void> {
    try {
      await deps.sleep(WELCOME_SETTLE_MS);
      const info = await deps.web.userInfo(user);
      if (!info.ok) {
        marks.set(user, { state: "failed", at: deps.now() });
        deps.log.warn("welcome.profile_failed", { code: info.code });
        return;
      }
      if (info.value.bot) {
        marks.set(user, { state: "done" });
        return;
      }
      if (!limiter.take("welcome", deps.now())) {
        // Over the cap: not welcomed now, and not recorded, so a later join can still be welcomed.
        marks.delete(user);
        deps.log.warn("welcome.rate_limited");
        return;
      }
      const sent = await deps.dm(user, text);
      if (sent.ok) {
        marks.set(user, { state: "done" });
        return;
      }
      marks.set(user, { state: "failed", at: deps.now() });
      deps.log.warn("welcome.dm_failed", { code: sent.code });
    } catch (err) {
      marks.set(user, { state: "failed", at: deps.now() });
      deps.log.warn("welcome.failed", { errorName: err instanceof Error ? err.name : "unknown" });
    }
  }

  return {
    async onJoin(event: JoinEvent): Promise<void> {
      if (event.channel !== deps.channelId || !event.user) return;
      if (!claim(event.user)) return;
      await welcome(event.user);
    },
  };
}

export default {
  name: "welcome",
  register(app: App, ctx: Ctx) {
    if (!ctx.config.welcomeEnabled || !ctx.config.welcomeChannelId) return;
    const welcome = createWelcome({
      channelId: ctx.config.welcomeChannelId,
      helpChannelId: ctx.config.helpChannelId,
      web: getSlackWeb(app.client, ctx.log),
      dm: ctx.dm,
      log: ctx.log,
      now: () => ctx.now().getTime(),
      sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    });
    app.event("member_joined_channel", async ({ event }) => {
      // Not awaited: the settle wait must not hold up Slack's acknowledgement. onJoin never throws.
      void welcome.onJoin(event as JoinEvent);
    });
  },
} satisfies BotModule;
