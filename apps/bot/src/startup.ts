// The steps of startup that index.ts runs: registering the desk and the optional modules, and shutting down cleanly.
// Separate from index.ts, which starts the bot as soon as it is imported.
// API: moduleKey(path), registerDesk(target), registerOptional(target, path, load), shutdownSteps(app, log, hooks, closers),
//      installShutdown(app, log, closers).
import type { App } from "@slack/bolt";
import type { BotModule, Ctx, Logger } from "./types";
import { shutdownHooks, type ShutdownHook } from "./shutdown";
import { createDeskModule, registerModulesSafely, type ProductionServices } from "./wiring";

export type OptionalModule = Pick<BotModule, "register"> & { name?: string };
export type StartupTarget = { app: App; ctx: Ctx; production: ProductionServices; log: Logger };

// A short identifier for the log, never the message (which can carry a path or user text). Bun's failed dynamic import is a
// ResolveMessage with a code, not an Error, so a value's own code or name is used when it looks like an identifier.
const IDENTIFIER = /^[A-Za-z_][\w.-]{0,63}$/;

export function errorName(error: unknown): string {
  if (error instanceof Error) return error.name;
  if (error && typeof error === "object") {
    const { code, name } = error as { code?: unknown; name?: unknown };
    for (const value of [code, name]) if (typeof value === "string" && IDENTIFIER.test(value)) return value;
  }
  return "unknown";
}

// "./modules/<key>/index.ts" is known by its folder.
export function moduleKey(path: string): string {
  return path.split("/")[2] ?? path;
}

// The desk needs a help channel. Returns the names registered.
export async function registerDesk({ app, ctx, production, log }: StartupTarget): Promise<string[]> {
  if (!ctx.config.helpChannelId) return [];
  try {
    await createDeskModule(production.desk!).register(app, ctx);
    return ["desk"];
  } catch (error) {
    log.error("module_load_failed", { module: "desk", errorName: errorName(error) });
    return [];
  }
}

// One optional module: the production instance if there is one, otherwise the imported file. A failure is logged, never thrown.
export async function registerOptional(
  { app, ctx, production, log }: StartupTarget,
  path: string,
  load: (path: string) => Promise<OptionalModule | null>,
): Promise<string[]> {
  const key = moduleKey(path);
  try {
    const mod = production.modules.get(key) ?? await load(path);
    if (!mod) return [];
    const configured = { name: mod.name ?? key, register: mod.register } as BotModule;
    if (typeof configured.register !== "function") {
      log.warn("module_has_no_register", { path });
      return [];
    }
    return await registerModulesSafely(app, ctx, [configured], log);
  } catch (error) {
    log.error("module_load_failed", { module: key, errorName: errorName(error) });
    return [];
  }
}

async function runHooks(log: Logger, hooks: readonly ShutdownHook[]): Promise<void> {
  for (const hook of hooks) {
    try {
      await hook();
    } catch (error) {
      log.warn("shutdown_hook_failed", { errorName: errorName(error) });
    }
  }
}

// The drain hooks first (each bounds its own wait, and a failing one is logged), then the app stops taking events. The closers
// run last: an event that arrives during the drain is still handled, so what its handler needs must still be open.
export async function shutdownSteps(
  app: Pick<App, "stop">,
  log: Logger,
  hooks: readonly ShutdownHook[],
  closers: readonly ShutdownHook[] = [],
): Promise<void> {
  await runHooks(log, hooks);
  try {
    await app.stop();
  } catch (err) {
    log.warn("stop_failed", { error: err });
  }
  await runHooks(log, closers);
}

export function installShutdown(app: Pick<App, "stop">, log: Logger, closers: readonly ShutdownHook[] = []): void {
  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("shutdown", { signal });
    await shutdownSteps(app, log, shutdownHooks(), closers);
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}
