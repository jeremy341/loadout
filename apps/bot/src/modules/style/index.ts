// Style training (W2.4). An admin starts or stops training in one channel, and every six hours the bot writes short style notes from the
// messages collected there since the last run. Off until STYLE_TRAINING_CHANNEL_ID is set. Nothing is backfilled, nothing is stored
// except the notes, and training is in memory: a restart turns it off. Anyone can opt out with a direct message, "style off" (and
// "style on" to come back). Every admin reply is private, and a start, a stop and a refused attempt at either are audited.
// API: createStyleModule({ safeguard, screen?, filter?, now?, timers? }) -> BotModule. The default export does nothing: the module needs the
//      safeguard, which wiring.ts supplies when it builds the module.
import type { App } from "@slack/bolt";
import { recordStaffAction, reasonOf } from "../../audit";
import { isOwnMessage } from "../../contracts/identity";
import type { FilterReply, Safeguard, Screen } from "../../contracts/safety";
import { getSlackWeb, type SlackWeb } from "../../slack/app";
import { escapeText } from "../../slack/egress";
import type { BotModule, Ctx, TimeoutScheduler } from "../../types";
import { createScreen } from "../safety/safeguard";
import { filterReply } from "../safety/filter";
import { createBuffer, type MessageBuffer } from "./buffer";
import { isPersonEvent, parseTrainingCommand, STYLE_INTERVAL_MS, styleDmWord, trainingRest, type StyleDmWord, type StyleEvent, type TrainingCommand } from "./command";
import { runStyle, type RunOutcome, type StyleRunEnv } from "./run";

export type StyleOptions = { safeguard: Safeguard; screen?: Screen; filter?: FilterReply; now?: () => number; timers?: TimeoutScheduler };

type TrainingState = {
  on: boolean;
  // Goes up on every stop, so a run that started before it saves nothing.
  generation: number;
  running: boolean;
  timer: unknown;
  lastRunAt: number | null;
  lastRunFailed: boolean;
  // People who sent "style off" since the process started.
  optedOut: Set<string>;
};

type Env = {
  ctx: Ctx;
  web: SlackWeb;
  channel: string;
  state: TrainingState;
  buffer: MessageBuffer;
  screen: Screen;
  safeguard: Safeguard;
  filter: FilterReply;
  now: () => number;
  timers: TimeoutScheduler;
};

type Refusal = { text: string; reason: string };
type TrainingAction = "training_started" | "training_stopped";

const ADMIN_ONLY = "Only admins can manage style training.";
const WRONG_CHANNEL = "Style training runs only in the training channel.";
const ALREADY_ON = "Style training is already on.";
const ALREADY_OFF = "Style training is already off.";
const STOPPED = "Style training is off.";
const STARTED = "Style training is on. It collects new messages in the training channel and writes the style notes every six hours. A restart turns it off.";
const CLEARED = " The style notes are cleared.";
const CLEAR_FAILED = " I could not clear the style notes just now. Try again in a moment.";
const OPT_OUT_SAVED = "Your messages will no longer be used for style notes. The current notes are replaced at the next run, not straight away. They hold no names or quotes.";
const OPT_OUT_UNSAVED = "I could not save that on the platform just now. Your messages stay out of style notes until the next restart, so try again to make it permanent.";
const OPT_IN_SAVED = "Your messages can be used for style notes again.";
const OPT_IN_UNSAVED = "I could not save that just now, so your messages stay out of style notes. Try again in a moment.";

const realTimers: TimeoutScheduler = {
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

function createState(): TrainingState {
  return { on: false, generation: 0, running: false, timer: null, lastRunAt: null, lastRunFailed: false, optedOut: new Set() };
}

function audit(env: Env, actor: string, action: TrainingAction, result: "ok" | "denied" | "error", reason?: string): void {
  void recordStaffAction(env.ctx.site, env.ctx.log, { actorSlackId: actor, actorKind: "staff", action, result, reason });
}

function schedule(env: Env): void {
  env.timers.clearTimer(env.state.timer);
  env.state.timer = env.timers.setTimer(() => void tick(env), STYLE_INTERVAL_MS);
}

function unschedule(env: Env): void {
  env.timers.clearTimer(env.state.timer);
  env.state.timer = null;
}

// One run at a time. A tick that finds a run still going tries again later, and the run reschedules itself when it ends.
async function tick(env: Env): Promise<void> {
  const { state } = env;
  if (!state.on) return;
  if (state.running) return schedule(env);
  state.running = true;
  try {
    await runOnce(env);
  } finally {
    state.running = false;
    if (state.on) schedule(env);
  }
}

async function runOnce(env: Env): Promise<void> {
  const generation = env.state.generation;
  const outcome = await attemptRun(env, () => env.state.generation === generation);
  if (outcome === "skipped" || outcome === "stale") return;
  env.state.lastRunAt = env.now();
  env.state.lastRunFailed = outcome === "failed";
  env.ctx.log.info("style.run", { outcome });
}

async function attemptRun(env: Env, isCurrent: () => boolean): Promise<RunOutcome> {
  try {
    return await runStyle(runEnv(env), isCurrent);
  } catch {
    env.ctx.log.warn("style.run_error");
    return "failed";
  }
}

function runEnv(env: Env): StyleRunEnv {
  return {
    ctx: env.ctx,
    buffer: env.buffer,
    optedOutNow: env.state.optedOut,
    names: async (userId) => {
      const found = await env.web.userInfo(userId);
      if (!found.ok) throw new Error("user_info_unavailable");
      return found.value.name;
    },
    filter: env.filter,
    now: env.now,
  };
}

function start(env: Env, actor: string): string {
  if (env.state.on) return ALREADY_ON;
  env.state.on = true;
  schedule(env);
  audit(env, actor, "training_started", "ok");
  return STARTED;
}

// Stopping ends collection and the timer, and empties the buffer. The generation change stops a run in flight from saving.
function stopTraining(env: Env): void {
  env.state.on = false;
  env.state.generation += 1;
  unschedule(env);
  env.buffer.clear();
}

async function stop(env: Env, actor: string, clear: boolean): Promise<string> {
  const wasOn = env.state.on;
  if (!wasOn && !clear) return ALREADY_OFF;
  if (wasOn) stopTraining(env);
  const prefix = wasOn ? STOPPED : ALREADY_OFF;
  if (!clear) {
    audit(env, actor, "training_stopped", "ok");
    return prefix;
  }
  return clearNotes(env, actor, prefix);
}

// "Cleared" is said only when the platform has cleared them. A refused clear still leaves training stopped.
async function clearNotes(env: Env, actor: string, prefix: string): Promise<string> {
  try {
    await env.ctx.site.clearStyle(actor);
  } catch (err) {
    audit(env, actor, "training_stopped", "error", `clear_failed ${reasonOf(err)}`);
    return `${prefix}${CLEAR_FAILED}`;
  }
  audit(env, actor, "training_stopped", "ok", "clear");
  return `${prefix}${CLEARED}`;
}

function lastRunText(state: TrainingState): string {
  if (state.lastRunAt === null) return "No run yet.";
  const when = new Date(state.lastRunAt).toISOString();
  return state.lastRunFailed ? `The last run at ${when} failed, and the previous notes were kept.` : `The last run at ${when} did not fail.`;
}

function statusText(env: Env): string {
  const on = env.state.on ? "on" : "off";
  return [`Style training is ${on}.`, lastRunText(env.state), "A restart turns training off."].join(" ");
}

function hintText(botName: string): string {
  return `Use ${botName}:train start, status, stop or stop clear.`;
}

async function commandText(env: Env, actor: string, command: TrainingCommand | null): Promise<string> {
  switch (command) {
    case "start":
      return start(env, actor);
    case "stop":
      return stop(env, actor, false);
    case "stop clear":
      return stop(env, actor, true);
    case "status":
      return statusText(env);
    default:
      return hintText(env.ctx.config.botName);
  }
}

// Admin only, and in the training channel only. Anything else is refused privately.
function refusalOf(env: Env, e: StyleEvent): Refusal | null {
  if (!env.ctx.isAdmin(e.user ?? "")) return { text: ADMIN_ONLY, reason: "not_admin" };
  if (e.channel !== env.channel) return { text: WRONG_CHANNEL, reason: "wrong_channel" };
  return null;
}

function actionOf(command: TrainingCommand | null): TrainingAction | null {
  if (command === "start") return "training_started";
  if (command === "stop" || command === "stop clear") return "training_stopped";
  return null;
}

async function handleTraining(env: Env, e: StyleEvent, rest: string): Promise<void> {
  const actor = e.user ?? "";
  const command = parseTrainingCommand(rest);
  const refusal = refusalOf(env, e);
  if (refusal) {
    const action = actionOf(command);
    if (action) audit(env, actor, action, "denied", refusal.reason);
    return replyPrivately(env, e, refusal.text);
  }
  return replyPrivately(env, e, await commandText(env, actor, command));
}

// Private by construction, as recap's replies are: an ephemeral message, and a direct message when Slack refuses the ephemeral one.
async function replyPrivately(env: Env, e: StyleEvent, text: string): Promise<void> {
  const safe = escapeText(text);
  const sent = await env.web.ephemeral({ channel: e.channel, user: e.user ?? "", text: safe });
  if (!sent.ok) await env.ctx.dm(e.user ?? "", safe);
}

async function saveOptOut(env: Env, user: string, optedOut: boolean): Promise<boolean> {
  try {
    await env.ctx.site.setStyleOptOut(user, optedOut);
    return true;
  } catch {
    env.ctx.log.warn("style.optout_unsaved");
    return false;
  }
}

function optOutText(word: StyleDmWord, saved: boolean): string {
  if (word === "off") return saved ? OPT_OUT_SAVED : OPT_OUT_UNSAVED;
  return saved ? OPT_IN_SAVED : OPT_IN_UNSAVED;
}

// Opting out takes effect at once, even if the platform does not take the write: the buffer is emptied and the person is left out of
// collection until the next restart. Only a saved change is confirmed in the reply.
async function handleStyleWord(env: Env, e: StyleEvent, word: StyleDmWord): Promise<void> {
  const user = e.user ?? "";
  const optedOut = word === "off";
  if (optedOut) {
    env.state.optedOut.add(user);
    env.buffer.forget(new Set([user]));
  }
  const saved = await saveOptOut(env, user, optedOut);
  if (saved && !optedOut) env.state.optedOut.delete(user);
  await env.ctx.say({ channel: e.channel, text: escapeText(optOutText(word, saved)) });
}

// A message in the training channel while training is on. Every one is screened first: a flagged message goes to the safeguarding
// route and is never kept. Then it is kept unless its author has opted out.
async function collect(env: Env, e: StyleEvent): Promise<void> {
  const text = e.text ?? "";
  if (!env.state.on || text.trim() === "") return;
  const screened = env.screen(text);
  if (screened.hit) {
    await env.safeguard.handle({ userId: e.user ?? "", channelId: e.channel, messageTs: e.ts, dm: false, kind: screened.kind });
    return;
  }
  if (env.state.optedOut.has(e.user ?? "")) return;
  env.buffer.add({ user: e.user ?? "", ts: e.ts, text, at: env.now() });
}

// Own posts are never read. A direct message is read only for the opt-out words, and a channel message only for a training
// request or, while training is on, as collected text.
async function onMessage(env: Env, event: StyleEvent): Promise<void> {
  if (isOwnMessage(event, { userId: env.ctx.botUserId, botId: env.ctx.botId })) return;
  if (!isPersonEvent(event)) return;
  const text = event.text ?? "";
  const word = event.channel_type === "im" ? styleDmWord(text) : null;
  if (word) return handleStyleWord(env, event, word);
  const rest = trainingRest(text, env.ctx.config.botName);
  if (rest !== null) return handleTraining(env, event, rest);
  if (event.channel === env.channel) return collect(env, event);
}

export function createStyleModule(options: StyleOptions): BotModule {
  return {
    name: "style",
    register(app, ctx) {
      const channel = ctx.config.styleTrainingChannelId;
      if (!channel) return;
      const env: Env = {
        ctx,
        web: getSlackWeb(app.client, ctx.log),
        channel,
        state: createState(),
        buffer: createBuffer(),
        screen: options.screen ?? createScreen(),
        safeguard: options.safeguard,
        filter: options.filter ?? filterReply,
        now: options.now ?? (() => ctx.now().getTime()),
        timers: options.timers ?? realTimers,
      };
      app.event("message", async ({ event }) => {
        await onMessage(env, event as unknown as StyleEvent).catch(() => ctx.log.warn("style.message_failed"));
      });
    },
  };
}

// Loaded by path alone this does nothing: the module needs the safeguard, which wiring.ts supplies when it builds the module.
const mod: BotModule = { name: "style", register() {} };
export default mod;
