// Public welcome. When someone joins the welcome channel, the bot greets them by mention in that channel once, after a short settle,
// and, when a staff member is set, pings them in the greeting's thread. The record of who was welcomed is in memory only: nothing is
// stored, and a restart forgets it.
// API: createWelcome(deps) -> { onJoin(event) } (never rejects).
//      default BotModule { name: "welcome", register(app, ctx) }, which registers nothing unless WELCOME_ENABLED is set.
import type { App } from "@slack/bolt";
import { createWindowLimiter } from "../../limits";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import type { BotModule, Ctx, Logger } from "../../types";
import { WELCOME_RETRY_AFTER_FAILURE_MS, WELCOME_SETTLE_MS, WELCOMES_PER_MINUTE, pingText, welcomeText } from "./rules";

export type WelcomeDeps = {
  channelId: string;
  helpChannelId: string;
  // The staff member pinged in the greeting's thread; empty means no ping.
  pingSlackId: string;
  web: Pick<SlackWeb, "userInfo">;
  say: Ctx["say"];
  random: () => number;
  log: Logger;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export type JoinEvent = { user?: string; channel?: string };
type Mark = { state: "pending" } | { state: "done" } | { state: "failed"; at: number };

export function createWelcome(deps: WelcomeDeps) {
  const marks = new Map<string, Mark>();
  const limiter = createWindowLimiter({ limit: WELCOMES_PER_MINUTE, windowMs: 60_000 });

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
      const posted = await deps.say({ channel: deps.channelId, text: welcomeText(user, deps.helpChannelId, deps.random()) });
      if (!posted) {
        marks.set(user, { state: "failed", at: deps.now() });
        deps.log.warn("welcome.post_failed");
        return;
      }
      marks.set(user, { state: "done" });
      if (deps.pingSlackId) await deps.say({ channel: deps.channelId, threadTs: posted.ts, text: pingText(deps.pingSlackId) });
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
      pingSlackId: ctx.config.welcomePingSlackId,
      web: getSlackWeb(app.client, ctx.log),
      say: ctx.say,
      random: Math.random,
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
