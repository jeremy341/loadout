// Production-only composition for safeguarding, filters and optional modules.
import type { App } from "@slack/bolt";
import { filterReply } from "./modules/safety/filter";
import { createSafetyModule } from "./modules/safety";
import { createScreen, createSafeguard } from "./modules/safety/safeguard";
import { createRecapModule } from "./modules/recap";
import { createStyleModule } from "./modules/style";
import { createSummaryModule } from "./modules/summary";
import { createDeskModule, type DeskOptions } from "./modules/desk";
import { createNoticesModule } from "./modules/notices/index";
import { commandCatalog } from "./modules/commands/catalog";
import { createCommandsModule } from "./modules/commands/index";
import type { BotModule, Ctx, Logger } from "./types";

export type ProductionServices = { modules: Map<string, BotModule>; desk?: DeskOptions };

export function buildProductionServices(app: App, ctx: Ctx, emoji: DeskOptions["emoji"]): ProductionServices {
  const screen = createScreen();
  const safeguard = createSafeguard({
    leadIds: ctx.config.safeguardLeadSlackIds,
    permalink: async (event) => {
      if (!event.messageTs) return null;
      try {
        const result = await app.client.chat.getPermalink({ channel: event.channelId, message_ts: event.messageTs });
        return result.permalink ?? null;
      } catch { return null; }
    },
    dmLead: (id, text) => ctx.dm(id, text),
    dmUser: (id, text) => ctx.dm(id, text),
    log: (event) => ctx.log.info(event),
    warn: (event) => ctx.log.warn(event),
  });
  const modules = new Map<string, BotModule>([
    ["safety", createSafetyModule({ screen, safeguard })],
    // The outbox, the fulfiller alert commands, and the ticket and invite deliveries. Built with the emoji names the desk uses.
    ["notices", createNoticesModule({ emoji })],
    // The commands module gets the screen and the safeguarding route for /loadout-fact's add, which the other optional modules are not passed.
    ["commands", createCommandsModule(commandCatalog, { facts: { screen, safeguard } })],
    ["recap", createRecapModule({ safeguard, screen, filter: filterReply })],
    ["style", createStyleModule({ safeguard, screen, filter: filterReply })],
    ["summary", createSummaryModule({ safeguard, screen, filter: filterReply })],
  ]);
  return { modules, desk: { emoji, screen, safeguard } };
}

export async function registerModulesSafely(app: App, ctx: Ctx, modules: readonly BotModule[], log: Logger): Promise<string[]> {
  const loaded: string[] = [];
  for (const module of modules) {
    try {
      await module.register(app, ctx);
      loaded.push(module.name);
    } catch (error) {
      log.error("module_load_failed", { module: module.name, errorName: error instanceof Error ? error.name : "unknown" });
    }
  }
  return loaded;
}

export { createDeskModule };
