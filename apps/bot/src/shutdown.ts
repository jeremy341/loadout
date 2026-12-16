// Work that must finish before the process exits on SIGINT or SIGTERM, such as the outbox tick in flight (a post without its ack
// would be posted again after the site's lease). Modules add a hook when they register; installShutdown (startup.ts) runs them,
// each within its own bound, before stopping the app. Kept free of imports so any module can use it without an import cycle.
// API: onShutdown(hook), shutdownHooks() -> the hooks in the order they were added.
export type ShutdownHook = () => Promise<void>;

const hooks: ShutdownHook[] = [];

export function onShutdown(hook: ShutdownHook): void {
  hooks.push(hook);
}

export function shutdownHooks(): readonly ShutdownHook[] {
  return hooks;
}
