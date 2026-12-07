// Production-only composition for Docs, published facts, safeguarding, filters and optional modules.
import type { App } from "@slack/bolt";
import { createModelGate, DEFAULT_LANES } from "./ai/gate";
import type { AnthropicCaller } from "./ai/anthropic";
import type { AppConfig } from "./config";
import { filterReply } from "./modules/safety/filter";
import { createSafetyModule } from "./modules/safety";
import { createScreen, createSafeguard } from "./modules/safety/safeguard";
import { createHttpDocsSource } from "./modules/docs/httpSource";
import { createDocsAnswerer } from "./modules/docs/answer";
import { createFactsProvider } from "./modules/program/facts";
import { createProgramModule } from "./modules/program";
import { createAdvisorModule } from "./modules/advisor";
import { createRecapModule } from "./modules/recap";
import { createStyleModule } from "./modules/style";
import { createSummaryModule } from "./modules/summary";
import { createDeskModule, type DeskOptions } from "./modules/desk";
import { createNoticesModule } from "./modules/notices/index";
import { commandCatalog } from "./modules/commands/catalog";
import { createCommandsModule } from "./modules/commands/index";
import type { AnswerAsker, BotModule, Ctx, Logger } from "./types";
import type { ModelGate, ModelLane } from "./contracts/model";

export type ProductionServices = { modules: Map<string, BotModule>; desk?: DeskOptions };

export function createProductionModelGate(input: { config: AppConfig; log: Logger; caller: AnthropicCaller | null; now?: () => number }) {
  return createModelGate({
    caller: input.caller,
    config: input.config,
    now: input.now ?? (() => Date.now()),
    log: input.log,
    // Docs calls carry the original asker's id; count them against the shared per-user window as well as the daily/lane caps.
    lanes: { docs: { ...DEFAULT_LANES.docs, countsForUser: true } },
  });
}

export function createLaneModelGate(gate: ModelGate, lane: ModelLane): ModelGate {
  return {
    enabled: () => gate.enabled(),
    tokensUsedToday: () => gate.tokensUsedToday(),
    call: (request) => gate.call({ ...request, lane }),
  };
}

export function buildProductionServices(app: App, ctx: Ctx, emoji: DeskOptions["emoji"]): ProductionServices {
  const docs = createHttpDocsSource({ baseUrl: ctx.config.siteBaseUrl, fetch: globalThis.fetch, log: ctx.log });
  const facts = createFactsProvider({ docs, now: () => ctx.now().getTime() });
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
  const answerers = new Map<ModelLane, ReturnType<typeof createDocsAnswerer>>();
  const answerLanes = ctx.config.docsAnswersEnabled ? (["desk", "ask", "docs"] as const) : [];
  for (const lane of answerLanes) {
    answerers.set(lane, createDocsAnswerer({
      siteBaseUrl: ctx.config.siteBaseUrl, site: ctx.site, fetch: globalThis.fetch, now: () => ctx.now().getTime(), log: ctx.log,
      ai: createLaneModelGate(ctx.ai, lane), docs, facts, screen, safeguard, filter: filterReply,
    }));
  }
  const screenOnly = async (question: string, asker?: AnswerAsker) => {
    const hit = asker?.lane === "ask" ? screen(question) : null;
    if (!asker || !hit?.hit) return null;
    await safeguard.handle({ userId: asker.userId, channelId: asker.channelId, dm: asker.dm ?? false, kind: hit.kind, reply: asker.reply });
    return { safeguarded: true as const };
  };
  ctx.answer = (question: string, asker?: AnswerAsker) => (answerers.get(asker?.lane ?? "docs") ?? answerers.get("docs") ?? screenOnly)(question, asker);
  const modules = new Map<string, BotModule>([
    ["safety", createSafetyModule({ screen, safeguard })],
    // The outbox, the fulfiller alert commands, and the ticket and invite deliveries. Built with the emoji names the desk uses.
    ["notices", createNoticesModule({ emoji })],
    // The commands module gets the screen and the safeguarding route for /loadout-fact's add, which the other optional modules are not passed.
    ["commands", createCommandsModule(commandCatalog, { facts: { screen, safeguard } })],
    ["program", createProgramModule({ docs, facts })],
    ["advisor", createAdvisorModule({ docs, screen, safeguard, filter: filterReply })],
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
