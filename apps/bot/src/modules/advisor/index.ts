// Slash command adapter. API: createAdvisorModule(deps) -> BotModule registering private /loadout-advise.
import type { App } from "@slack/bolt";
import { commandCatalog, type CommandCatalog, type CommandInfo } from "../commands/catalog";
import { createSlashReply, escapeText, joinSafe, safeLink, userText } from "../../slack/egress";
import type { AdvisorDeps } from "./advise";
import { adviseIdea } from "./advise";
import type { BotModule, Ctx } from "../../types";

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
      app.command("/loadout-advise", async ({ ack, command, respond }) => {
        await ack();
        ctx.stats.commandsRun += 1;
        const reply = createSlashReply({ respond, log: ctx.log, name: "/loadout-advise" });
        const dm = command.channel_name === "directmessage";
        if (!ctx.config.trackAdvisorEnabled) {
          // Off, the idea is still screened, so a person who may need help is answered.
          const hit = deps.screen(command.text ?? "");
          if (hit.hit) await deps.safeguard.handle({ userId: command.user_id, channelId: command.channel_id, dm, kind: hit.kind, reply: async (text) => reply({ text }) });
          else await reply({ text: escapeText(ADVISOR_OFF) });
          return;
        }
        const advisorDeps: AdvisorDeps = { ...deps, ai: ctx.ai, siteBaseUrl: deps.siteBaseUrl ?? ctx.config.siteBaseUrl };
        const answer = await adviseIdea({
          idea: command.text ?? "", userId: command.user_id, channelId: command.channel_id,
          dm, reply: async (text) => reply({ text }),
        }, advisorDeps);
        if (!answer || answer.safeguarded) return;
        const links = answer.links.map((path) => safeLink(`${advisorDeps.siteBaseUrl}${path}`, path));
        await reply({ text: joinSafe([userText(answer.text), ...links]) });
      });
    },
  };
}

// Boot-time S6 wiring supplies the DocsSource and S2 services through createAdvisorModule.
const unconfigured: BotModule = { name: "advisor", register() {} };
export default unconfigured;
