// Slash command adapter. API: createAdvisorModule(deps) -> BotModule registering private /loadout-advise.
import type { App } from "@slack/bolt";
import { commandCatalog, type CommandCatalog, type CommandInfo } from "../commands/catalog";
import { createSlashReply, escapeText, joinSafe, safeLink, userText } from "../../slack/egress";
import type { AdvisorDeps } from "./advise";
import { adviseIdea } from "./advise";
import type { BotModule, Ctx } from "../../types";
import { createWindowLimiter } from "../../limits";
import { COMMANDS_PER_MINUTE, TOO_MANY_COMMANDS_TEXT } from "../commands/rules";

export type AdvisorModuleDeps = Omit<AdvisorDeps, "ai" | "siteBaseUrl" | "model"> & { siteBaseUrl?: string; catalog?: CommandCatalog };

export const ADVISOR_OFF = "The track advisor is turned off.";
const ADVISOR_COMMAND: CommandInfo = {
  name: "/loadout-advise",
  usage: "/loadout-advise <idea>",
  summary: "Get guidance on a project idea, its track, and useful evidence to show.",
  audience: "everyone",
};

function addCatalogCommand(catalog: CommandCatalog): void {
  if (!catalog.list().some((item) => item.name === ADVISOR_COMMAND.name)) catalog.add(ADVISOR_COMMAND);
}

export function createAdvisorModule(deps: AdvisorModuleDeps): BotModule {
  const catalog = deps.catalog ?? commandCatalog;
  return {
    name: "advisor",
    register(app: App, ctx: Ctx): void {
      addCatalogCommand(catalog);
      // The same per-person limit as the other /loadout-* commands, checked before any model call.
      const limiter = createWindowLimiter({ limit: COMMANDS_PER_MINUTE, windowMs: 60_000 });
      app.command("/loadout-advise", async ({ ack, command, respond }) => {
        await ack();
        ctx.stats.commandsRun += 1;
        const reply = createSlashReply({ respond, log: ctx.log, name: "/loadout-advise" });
        if (!ctx.config.trackAdvisorEnabled) {
          await reply({ text: escapeText(ADVISOR_OFF) });
          return;
        }
        if (!limiter.take(command.user_id ?? "", ctx.now().getTime())) {
          await reply({ text: escapeText(TOO_MANY_COMMANDS_TEXT) });
          return;
        }
        const advisorDeps: AdvisorDeps = { ...deps, ai: ctx.ai, siteBaseUrl: deps.siteBaseUrl ?? ctx.config.siteBaseUrl };
        const answer = await adviseIdea({
          idea: command.text ?? "", userId: command.user_id, channelId: command.channel_id,
        }, advisorDeps);
        if (!answer) return;
        const links = answer.links.map((path) => safeLink(`${advisorDeps.siteBaseUrl}${path}`, path));
        await reply({ text: joinSafe([userText(answer.text), ...links]) });
      });
    },
  };
}

// Boot-time S6 wiring supplies the DocsSource and S2 services through createAdvisorModule.
const unconfigured: BotModule = { name: "advisor", register() {} };
export default unconfigured;
