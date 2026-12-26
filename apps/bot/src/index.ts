// Entry point. Loads and validates config, opens the bot's own database connection and builds its data access (the in-memory fake when
// BOT_FAKE_SITE=1, local only), builds the Slack app over Socket Mode and Ctx, registers the modules in order (desk, then the optional
// modules), connects to Slack, starts the health server and shuts down cleanly on SIGINT or SIGTERM.
// Builds ctx.ai (the one model gate, disabled without a key) and the bot's two ids for ctx.botUserId and ctx.botId.
// HTTP: GET /health and /ready on PORT, for the host's probes (health.ts). Slack traffic arrives over Socket Mode, not HTTP.
import { createAccess } from "./access";
import { createAnthropicCaller } from "./ai/anthropic";
import { ConfigError, loadConfig, redact, type AppConfig } from "./config";
import { resolveBotIdentity } from "./contracts/identity";
import type { ModelGate } from "./contracts/model";
import { createLogger } from "./log";
import { createPostgres, type Db } from "./db/db";
import { createDbSite } from "./db/store";
import { startHealthServer, trackSlack } from "./health";
import { createSlackApp, getSlackWeb, slackSocket } from "./slack/app";
import { createFakeSite } from "./site/fake";
import { createPlatformClient } from "./site/client";
import type { Ctx, Logger, SiteClient, Stats } from "./types";
import { errorName, installShutdown, registerDesk, registerOptional, type OptionalModule, type StartupTarget } from "./startup";
import { buildProductionServices, createProductionModelGate } from "./wiring";

// Optional modules. Each folder default-exports a BotModule (or exports register(app, ctx)). A module that fails to import or register
// is logged as module_load_failed and skipped; the others still start.
const OPTIONAL_MODULES = [
  "./modules/commands/index.ts",
  "./modules/program/index.ts",
  "./modules/advisor/index.ts",
  "./modules/tools/index.ts",
  "./modules/notices/index.ts",
  "./modules/orphan/index.ts",
  "./modules/recap/index.ts",
  "./modules/style/index.ts",
  "./modules/memory/index.ts",
  "./modules/summary/index.ts",
  "./modules/reactdelete/index.ts",
  "./modules/welcome/index.ts",
  "./modules/chat/index.ts",
  "./modules/fun/index.ts",
] as const;

// A failed import (a missing folder included) is thrown to registerOptional, which logs module_load_failed with the error's code
// and carries on with the other modules.
async function loadOptional(path: string): Promise<OptionalModule> {
  // A variable path on purpose, so tsc does not need every module folder.
  const loaded = (await import(path)) as { default?: OptionalModule } & Partial<OptionalModule>;
  // Modules default-export a BotModule; a named register export is accepted too.
  return (loaded.default ?? (loaded as OptionalModule)) as OptionalModule;
}

// Every model call goes through this gate. Without the API key it refuses every call.
function createAiGate(config: AppConfig, log: Logger): ModelGate {
  const caller = config.anthropicApiKey ? createAnthropicCaller({ apiKey: config.anthropicApiKey }) : null;
  const gate = createProductionModelGate({ caller, config, log });
  return gate;
}

function loadConfigOrExit(): AppConfig {
  try {
    return loadConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`Config problems:
${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}

type Runtime = { config: AppConfig; log: Logger; site: SiteClient };

async function buildContext({ config, log, site }: Runtime) {
  const app = createSlackApp(config, { log });
  const botIdentity = await resolveBotIdentity(app.client);
  const web = getSlackWeb(app.client, log);
  const acl = createAccess({ site, adminSlackIds: config.adminSlackIds, onError: (code) => log.warn("helpers_unavailable", { code }) });

  const stats: Stats = { ticketsOpened: 0, answeredFromDocs: 0, autoClosed: 0, remindersSent: 0, commandsRun: 0 };
  const ctx: Ctx = {
    config,
    site,
    log,
    stats,
    botUserId: botIdentity.userId,
    botId: botIdentity.botId,
    ai: createAiGate(config, log),
    now: () => new Date(),
    isHelper: acl.isHelper,
    isAdmin: acl.isAdmin,
    answer: async () => null,
    say: web.say,
    dm: web.dm,
  };
  return { app, ctx };
}

// Desk first, then the optional modules in the order listed.
async function registerAll(target: StartupTarget): Promise<string[]> {
  const registered = await registerDesk(target);
  for (const path of OPTIONAL_MODULES) registered.push(...await registerOptional(target, path, loadOptional));
  return registered;
}

async function main(): Promise<void> {
  const config = loadConfigOrExit();
  const log = createLogger(config.logLevel);
  const fakeSite = config.fakeSite;
  const db: Db | null = fakeSite ? null : createPostgres(config.databaseUrl);
  const platform = createPlatformClient({ baseUrl: config.siteBaseUrl, serviceKey: config.serviceKey });
  const site = db ? createDbSite({ db, platform, admins: config.adminSlackIds }) : createFakeSite();
  // A wrong address or password fails here, before Slack is connected, rather than at the first ticket.
  if (db) await db.query("SELECT 1");

  const { app, ctx } = await buildContext({ config, log, site });
  const production = buildProductionServices(app, ctx, config.emoji);
  const registered = await registerAll({ app, ctx, production, log });

  // Listening before the start, so the first "connected" is seen.
  const slack = trackSlack(slackSocket(app));
  await app.start();
  const health = startHealthServer(config.port, slack);
  log.info("started", {
    transport: "socket_mode",
    port: config.port,
    botName: config.botName,
    helpChannel: redact(config.helpChannelId),
    fakeSite,
    modules: registered,
  });
  // Closed after Slack is disconnected: until then an event can still arrive and need the database.
  installShutdown(app, log, [
    async () => {
      health.stop();
      await db?.close();
    },
  ]);
}

main().catch((err: unknown) => {
  console.error(JSON.stringify({ level: "error", event: "startup_failed", errorName: errorName(err) }));
  process.exit(1);
});
