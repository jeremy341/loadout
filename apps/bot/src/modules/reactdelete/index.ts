// Delete a bot message by reaction (spec W1.3). A helper who adds the configured reaction to a message the bot posted outside the
// help channel deletes that message. Everyone else gets nothing: no reply, no record, no hint that the rule exists. Nothing is stored;
// the only write is the audit line for a deletion.
// API: createReactDelete(deps) -> { onReaction(event) } (never rejects);
//      default BotModule { name: "reactdelete", register(app, ctx) }, which registers nothing when DELETE_REACTION_EMOJI is empty.
import type { App } from "@slack/bolt";
import { recordStaffAction, reasonOf } from "../../audit";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import type { BotModule, Ctx, Logger, SiteClient } from "../../types";
import { deleteTarget, type DeleteRules, type ReactionAdded } from "./rules";

export type ReactDeleteDeps = DeleteRules & {
  // Helpers, and admins (ctx.isHelper counts both).
  isHelper(slackId: string): Promise<boolean>;
  web: Pick<SlackWeb, "remove">;
  site: Pick<SiteClient, "recordAudit">;
  log: Logger;
};

export function createReactDelete(deps: ReactDeleteDeps) {
  const audit = (reactor: string, result: "ok" | "error", reason?: string) =>
    recordStaffAction(deps.site, deps.log, { actorSlackId: reactor, actorKind: "staff", action: "bot_message_deleted", result, reason });

  return {
    async onReaction(event: ReactionAdded): Promise<void> {
      try {
        const target = deleteTarget(event, deps);
        if (!target) return;
        if (!(await deps.isHelper(target.reactor))) return;
        const removed = await deps.web.remove(target.channel, target.ts);
        if (removed.ok) {
          await audit(target.reactor, "ok");
          return;
        }
        // Already gone: nothing to do and nothing to record. A refusal is logged once and never retried.
        if (removed.code === "message_not_found") return;
        deps.log.warn("reactdelete.failed", { code: removed.code });
        await audit(target.reactor, "error", removed.code);
      } catch (err) {
        deps.log.warn("reactdelete.failed", { code: reasonOf(err) });
      }
    },
  };
}

export default {
  name: "reactdelete",
  register(app: App, ctx: Ctx) {
    if (!ctx.config.deleteReactionEmoji) return;
    const handler = createReactDelete({
      emoji: ctx.config.deleteReactionEmoji,
      helpChannelId: ctx.config.helpChannelId,
      botUserId: ctx.botUserId,
      isHelper: ctx.isHelper,
      web: getSlackWeb(app.client, ctx.log),
      site: ctx.site,
      log: ctx.log,
    });
    app.event("reaction_added", async ({ event }) => {
      // Not awaited: Slack needs the acknowledgement at once. onReaction never throws.
      void handler.onReaction(event as ReactionAdded);
    });
  },
} satisfies BotModule;
