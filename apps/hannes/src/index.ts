import { app } from "./slack/app.js";
import { runtime } from "./runtime.js";
import { setBotIdentity } from "./slack/identity.js";
import { registerCommands } from "./commands/index.js";
import { loadFacts } from "./loadout/facts.js";
import { loadMemory, loadPersonalityMemory } from "./memory/users.js";
import { loadProgramMemory } from "./memory/program.js";
import { loadStyleMemory } from "./memory/style.js";
import { startDocsRefreshLoop, warmPages } from "./docs/store.js";
import { startJobTicker } from "./jobs.js";
import { loadPendingPolls } from "./chat/polls.js";
import { scheduleDailyCompact } from "./chat/dailyCompact.js";
import { autoCloseOldTickets } from "./tickets/service.js";
import { startHttp } from "./http/index.js";
import { BRAND, PROGRAM } from "./config.js";
import { dbEnabled } from "./db/client.js";

// Boot (SPEC §7.2).
//
// The order is not cosmetic:
//
//  1. **Identity before handlers.** `botIdentity.userId` is what every "is this me?" guard reads.
//     Bolt can deliver an event the instant the socket opens, and a message handler that runs
//     before `auth.test` would see a null bot id and reply to itself.
//  2. **Memory before handlers, for the same reason.** The persona is assembled per reply from the
//     loaded style notes and program facts; starting the socket first means the first few answers
//     are built from an empty persona, which is exactly the kind of inconsistency that gets
//     reported as "it answered differently this time".
//  3. **Handlers before `app.start()`.** Bolt matches by constraint at receive time; a listener
//     registered after the socket opens still works, but a command typed in the gap does not.
//  4. **Everything durable is re-armed, then the tickers start.** Polls and jobs read their own
//     rows back from Postgres so a restart cannot lose a promise; the scheduler is started after
//     that reload so a job that came due during downtime is picked up on the first tick, not
//     skipped.
//
// Nothing here throws on a soft dependency. No database, no OpenRouter key and no docs site are
// each survivable — the bot degrades and says so in its answers — so the boot log states which of
// them are actually present.

async function main(): Promise<void> {
  const auth = await app.client.auth.test();
  setBotIdentity(String(auth.user_id ?? ""), String(auth.app_id ?? ""), auth.team ? String(auth.team) : undefined);
  console.log(`[boot] ${BRAND.name} as @${auth.user} in ${auth.team ?? "workspace"}`);

  await Promise.all([loadMemory().catch(soft("user memory")), loadPersonalityMemory().catch(soft("personality memory")), loadProgramMemory().catch(soft("program memory")), loadStyleMemory().catch(soft("style memory"))]);

  // Facts drive every calculator. Loading them here means the first `/hannes-ore` of the day does
  // not pay the fetch, and a failure is only a warning: `loadFacts` re-reads on demand and the
  // calculators refuse to answer rather than guess.
  await loadFacts().catch(soft("program facts"));

  // Import side effects: these modules register their own Bolt listeners at import time.
  await import("./tickets/events.js");
  await import("./tickets/actions.js");
  await import("./tickets/views.js");
  await import("./chat/messageHandler.js");
  await import("./chat/deleteReaction.js");
  await import("./chat/welcomeMessages.js");
  await import("./ships/actions.js");
  registerCommands();

  startDocsRefreshLoop();
  warmPages();
  await loadPendingPolls().then((n) => n && console.log(`[boot] re-armed ${n} open poll(s)`)).catch(soft("polls"));
  startJobTicker();
  scheduleDailyCompact();
  startSweep();
  startHttp();

  // Socket Mode: no listen port for Slack. The HTTP side is `startHttp()` above, on its own
  // server, so Bolt is started with no arguments.
  await app.start();
  console.log(`[boot] socket open · db ${dbEnabled() ? "on" : "OFF"} · docs ${PROGRAM.site} · AI ${runtime.openrouterKey ? "on" : "OFF (docs answers only)"}`);
  if (!runtime.helpChannel) console.warn("[boot] HANNES_HELP_CHANNEL is not set — ticket intake is off and the bot will not answer in channels");
}

/** A soft dependency logs one line and continues; it must never abort the boot. */
function soft(what: string) {
  return (e: unknown) => console.warn(`[boot] ${what} unavailable:`, (e as Error).message);
}

/**
 * The stale-ticket sweep, on an interval rather than a cron, because the process is long-lived and
 * `autoCloseOldTickets` is already idempotent: it closes by conditional update, so two overlapping
 * runs cannot both post a "closing" message.
 */
function startSweep(): void {
  const SWEEP_MS = 30 * 60_000;
  const run = () => autoCloseOldTickets().catch((e: unknown) => console.error("[boot] sweep failed:", (e as Error).message));
  const timer = setInterval(run, SWEEP_MS);
  timer.unref?.();
  setTimeout(run, 60_000).unref?.();
}

process.on("unhandledRejection", (reason) => {
  // Logged, not fatal. An unhandled rejection inside a Slack handler has already been answered (or
  // dropped) — killing the pod loses the socket for every other conversation in flight.
  console.error("[fatal-guard] unhandled rejection:", reason instanceof Error ? reason.stack : String(reason));
});

process.on("uncaughtException", (e) => {
  console.error("[fatal-guard] uncaught exception:", e.stack ?? e.message);
});

main().catch((e) => {
  console.error(`[boot] ${BRAND.name} could not start:`, e instanceof Error ? e.message : e);
  process.exit(1);
});
