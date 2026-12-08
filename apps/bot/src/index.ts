// Entry point. Loads and validates config, builds the Slack app and the site client (the in-memory fake when
// BOT_FAKE_SITE=1), builds Ctx, registers the modules in order (desk, then the optional modules whose folders exist),
// starts the HTTP server and shuts down cleanly on SIGINT or SIGTERM.
// Builds ctx.ai (the one model gate, disabled without a key) and the bot's two ids for ctx.botUserId and ctx.botId.
// Routes: POST /slack/events (Bolt), GET /health -> {"ok":true}.
import { createAccess } from "./access";
import { createAnthropicCaller } from "./ai/anthropic";
import { ConfigError, loadConfig, redact, type AppConfig } from "./config";
import { resolveBotIdentity } from "./contracts/identity";
import type { ModelGate } from "./contracts/model";
import { createLogger } from "./log";
import { createSlackApp, getSlackWeb, type CustomRoute } from "./slack/app";
import { createFakeSite } from "./site/fake";
import { createSiteClient } from "./site/client";
import type { Ctx, Logger, SiteClient, Stats } from "./types";
import { errorName, installShutdown, registerDesk, registerOptional, warnMissingSafeguardWording, type OptionalModule, type StartupTarget } from "./startup";
import { buildProductionServices, createProductionModelGate } from "./wiring";

// Optional modules. Each folder default-exports a BotModule (or exports register(app, ctx)). A missing folder is skipped; any other import error stops startup.
const OPTIONAL_MODULES = [
  "./modules/commands/index.ts",
  "./modules/program/index.ts",
  "./modules/advisor/index.ts",
  "./modules/tools/index.ts",
  "./modules/notices/index.ts",
  "./modules/orphan/index.ts",
  "./modules/safety/index.ts",
  "./modules/recap/index.ts",
  "./modules/style/index.ts",
  "./modules/memory/index.ts",
  "./modules/summary/index.ts",
  "./modules/reactdelete/index.ts",
  "./modules/welcome/index.ts",
] as const;

async function loadOptional(path: string): Promise<OptionalModule | null> {
  try {
    // A variable path on purpose: the folders may not exist yet, and tsc must not need them to.
    const loaded = (await import(path)) as { default?: OptionalModule } & Partial<OptionalModule>;
    // Modules default-export a BotModule; a named register export is accepted too.
    return (loaded.default ?? (loaded as OptionalModule)) as OptionalModule;
  } catch (err) {
    if (isMissingModule(err, path)) return null;
    throw err;
  }
}

// Only "this exact file is missing" counts as missing. A broken import inside an existing module still fails.
function isMissingModule(err: unknown, path: string): boolean {
  if (!(err instanceof Error)) return false;
  const missing = ("code" in err && err.code === "ERR_MODULE_NOT_FOUND") || /Cannot find (module|package)|Module not found/.test(err.message);
  const target = path.replace(/^\.\//, "").replace(/\.ts$/, "");
  return missing && err.message.includes(target);
}

// Every model call goes through this gate. No API key, or no safeguarding lead, and it refuses every call.
function createAiGate(config: AppConfig, log: Logger): ModelGate {
  const caller = config.anthropicApiKey ? createAnthropicCaller({ apiKey: config.anthropicApiKey }) : null;
  const gate = createProductionModelGate({ caller, config, log });
  if (config.anthropicApiKey && !gate.enabled()) log.warn("ai_off_no_safeguard_lead");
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

const HEALTH_ROUTE: CustomRoute = {
  path: "/health",
  method: ["GET"],
  handler: (_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  },
};

type Runtime = { config: AppConfig; log: Logger; site: SiteClient };

async function buildContext({ config, log, site }: Runtime) {
  const app = createSlackApp(config, { log, customRoutes: [HEALTH_ROUTE] });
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
  warnMissingSafeguardWording(log);
  const fakeSite = process.env.BOT_FAKE_SITE === "1";
  const site = fakeSite ? createFakeSite() : createSiteClient({ baseUrl: config.siteBaseUrl, serviceKey: config.serviceKey });

  const { app, ctx } = await buildContext({ config, log, site });
  const production = buildProductionServices(app, ctx, config.emoji);
  const registered = await registerAll({ app, ctx, production, log });

  await app.start(config.port);
  log.info("started", {
    port: config.port,
    botName: config.botName,
    helpChannel: redact(config.helpChannelId),
    fakeSite,
    modules: registered,
  });
  installShutdown(app, log);
}

main().catch((err: unknown) => {
  console.error(JSON.stringify({ level: "error", event: "startup_failed", errorName: errorName(err) }));
  process.exit(1);
});
