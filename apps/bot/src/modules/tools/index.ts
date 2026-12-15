// Reminders, countdowns and polls (spec section 7). Registers /loadout-remind, /loadout-countdown and /loadout-poll.
// API: default BotModule { name: "tools", register(app, ctx) }.
// The three commands share one limit of COMMANDS_PER_MINUTE uses a minute per person, checked before anything is parsed or posted.
// Flow: a command acks at once, validates, stores the job through the site, then schedules it in memory.
// At startup the pending jobs are loaded from the site and scheduled again, so a restart loses nothing.
import { createSlashReply, escapeText, mention, mrkdwn, userText } from "../../slack/egress";
import type { BotModule, Ctx, JobRow } from "../../types";
import type { App } from "@slack/bolt";
import { DURATION_ERROR_TEXT, POLL_ERROR_TEXT, isCountdownPayload, isPollPayload, isReminderPayload, parseDuration, parsePoll } from "./parse";
import { NUMBER_REACTIONS, countVotes, formatResults, pollText, type SlackReaction } from "./poll";
import { createScheduler, realTimers, type Scheduler } from "./scheduler";
import { createWindowLimiter, type WindowLimiter } from "../../limits";
import { COMMANDS_PER_MINUTE, TOO_MANY_COMMANDS_TEXT } from "../commands/rules";

export const MAX_PENDING_REMINDERS = 20;
export const MAX_PENDING_COUNTDOWNS = 5;
const MAX_REMINDER_TEXT = 300;
const MAX_COUNTDOWN_LABEL = 100;

// Splits "10min rest of text" into the time and the rest.
function splitFirstWord(text: string): { head: string; rest: string } | null {
  const m = /^(\S+)\s+([\s\S]+)$/.exec(text.trim());
  if (!m || m[1] === undefined || m[2] === undefined) return null;
  return { head: m[1], rest: m[2].trim() };
}

async function runJob(client: PollClient, ctx: Ctx, job: JobRow): Promise<void> {
  try {
    if (job.kind === "reminder" && isReminderPayload(job.payload)) {
      const res = await ctx.dm(job.ownerSlackId, mrkdwn`Reminder: ${userText(job.payload.text)}`);
      if (res.ok) ctx.stats.remindersSent += 1;
      else ctx.log.warn("reminder.undelivered", { code: res.code, final: res.final });
    } else if (job.kind === "countdown" && isCountdownPayload(job.payload)) {
      await ctx.say({ channel: job.payload.channelId, text: mrkdwn`${mention(job.ownerSlackId)} time is up: ${userText(job.payload.label, { oneLine: true, defangDomains: true })}` });
    } else if (job.kind === "poll" && isPollPayload(job.payload)) {
      const p = job.payload;
      // reactions.get returns the message's reactions; votes are counted per option number.
      const res = (await client.reactions.get({ channel: p.channelId, timestamp: p.messageTs })) as {
        message?: { reactions?: SlackReaction[] };
      };
      const reactions = res.message?.reactions ?? [];
      const votes = p.options.map((_, i) => countVotes(reactions.find((r) => r.name === NUMBER_REACTIONS[i]), ctx.botUserId));
      await ctx.say({ channel: p.channelId, text: formatResults(p.question, p.options, votes), threadTs: p.messageTs });
    } else {
      ctx.log.warn("job.skipped", { kind: job.kind, id: job.id });
    }
  } finally {
    // A job is finished even when it fails, so a broken row cannot be retried forever.
    await ctx.site.finishJob(job.id).catch(() => ctx.log.warn("job.finish_failed", { id: job.id }));
  }
}

type PollClient = {
  reactions: {
    add(args: { channel: string; timestamp: string; name: string }): Promise<unknown>;
    get(args: { channel: string; timestamp: string }): Promise<unknown>;
  };
};

type CommandDeps = { ctx: Ctx; client: PollClient; scheduler: Scheduler; limiter: WindowLimiter };

// False (and the person told) when they have used up this minute's tools commands.
function withinLimit({ ctx, limiter }: CommandDeps, userId: string): boolean {
  return limiter.take(userId, ctx.now().getTime());
}

// What differs between /loadout-remind and /loadout-countdown.
type TimedCommand = {
  command: string;
  kind: "reminder" | "countdown";
  usage: string;
  maxLength: number;
  tooLong: string;
  maxPending: number;
  tooMany: string;
  failed: string;
  payload(rest: string, channelId: string): Record<string, unknown>;
  confirm(head: string): string;
};

const TIMED_COMMANDS: readonly TimedCommand[] = [
  {
    command: "/loadout-remind",
    kind: "reminder",
    usage: "Use: /loadout-remind <time> <text>, for example /loadout-remind 10min stretch",
    maxLength: MAX_REMINDER_TEXT,
    tooLong: `Keep the reminder to ${MAX_REMINDER_TEXT} characters or fewer.`,
    maxPending: MAX_PENDING_REMINDERS,
    tooMany: `You can have ${MAX_PENDING_REMINDERS} reminders pending. Wait for one to go off first.`,
    failed: "I could not save that reminder. Try again in a moment.",
    payload: (rest) => ({ text: rest }),
    confirm: (head) => `Got it. I will DM you in ${head}.`,
  },
  {
    command: "/loadout-countdown",
    kind: "countdown",
    usage: "Use: /loadout-countdown <time> <label>, for example /loadout-countdown 25min break",
    maxLength: MAX_COUNTDOWN_LABEL,
    tooLong: `Keep the label to ${MAX_COUNTDOWN_LABEL} characters or fewer.`,
    maxPending: MAX_PENDING_COUNTDOWNS,
    tooMany: `You can have ${MAX_PENDING_COUNTDOWNS} countdowns pending.`,
    failed: "I could not save that countdown. Try again in a moment.",
    payload: (rest, channelId) => ({ label: rest, channelId }),
    confirm: (head) => `Countdown set. It posts here in ${head}.`,
  },
];

type TimedRequest = { head: string; rest: string; ms: number };

// The time and the text of a request, or what to tell the person when it cannot be used.
function readTimed(text: string, spec: TimedCommand): TimedRequest | { problem: string } {
  const parts = splitFirstWord(text);
  if (!parts) return { problem: spec.usage };
  const dur = parseDuration(parts.head);
  if ("error" in dur) return { problem: DURATION_ERROR_TEXT[dur.error] };
  if (parts.rest.length > spec.maxLength) return { problem: spec.tooLong };
  return { head: parts.head, rest: parts.rest, ms: dur.ms };
}

function runAt(ctx: Ctx, ms: number): string {
  return new Date(ctx.now().getTime() + ms).toISOString();
}

// Stores and schedules the job unless the person already has the most allowed. Returns what to tell them.
async function createTimed(
  { ctx, scheduler }: CommandDeps,
  spec: TimedCommand,
  request: TimedRequest,
  from: { userId: string; channelId: string },
): Promise<string> {
  if ((await ctx.site.countJobs(from.userId, spec.kind)) >= spec.maxPending) return spec.tooMany;
  const job = await ctx.site.createJob({
    kind: spec.kind,
    ownerSlackId: from.userId,
    runAt: runAt(ctx, request.ms),
    payload: spec.payload(request.rest, from.channelId),
  });
  scheduler.schedule(job);
  return spec.confirm(request.head);
}

function registerTimedCommand(app: App, deps: CommandDeps, spec: TimedCommand): void {
  const { ctx } = deps;
  app.command(spec.command, async ({ ack, command, respond }) => {
    await ack();
    const reply = createSlashReply({ respond, log: ctx.log, name: spec.command });
    ctx.stats.commandsRun += 1;
    if (!withinLimit(deps, command.user_id)) {
      await reply({ text: escapeText(TOO_MANY_COMMANDS_TEXT) });
      return;
    }
    const request = readTimed(command.text, spec);
    if ("problem" in request) {
      await reply({ text: escapeText(request.problem) });
      return;
    }
    try {
      const said = await createTimed(deps, spec, request, { userId: command.user_id, channelId: command.channel_id });
      await reply({ text: escapeText(said) });
    } catch {
      await reply({ text: escapeText(spec.failed) });
    }
  });
}

// Number reactions are a convenience: a failed one is logged, the poll still works from the text.
async function addNumberReactions({ ctx, client }: CommandDeps, message: { channel: string; timestamp: string }, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const name = NUMBER_REACTIONS[i];
    if (!name) break;
    try {
      await client.reactions.add({ ...message, name });
    } catch {
      ctx.log.warn("poll.reaction_failed", { index: i });
    }
  }
}

async function schedulePollClose({ ctx, scheduler }: CommandDeps, ownerSlackId: string, durationMs: number, payload: Record<string, unknown>): Promise<void> {
  try {
    const job = await ctx.site.createJob({ kind: "poll", ownerSlackId, runAt: runAt(ctx, durationMs), payload });
    scheduler.schedule(job);
  } catch {
    ctx.log.warn("poll.schedule_failed");
  }
}

function registerPollCommand(app: App, deps: CommandDeps): void {
  const { ctx } = deps;
  app.command("/loadout-poll", async ({ ack, command, respond }) => {
    await ack();
    const reply = createSlashReply({ respond, log: ctx.log, name: "/loadout-poll" });
    ctx.stats.commandsRun += 1;
    if (!withinLimit(deps, command.user_id)) {
      await reply({ text: escapeText(TOO_MANY_COMMANDS_TEXT) });
      return;
    }
    const parsed = parsePoll(command.text);
    if ("error" in parsed) {
      await reply({ text: escapeText(POLL_ERROR_TEXT[parsed.error]) });
      return;
    }
    const posted = await ctx.say({ channel: command.channel_id, text: pollText(parsed.question, parsed.options) });
    if (!posted) {
      await reply({ text: escapeText("I could not post the poll. Try again in a moment.") });
      return;
    }
    await addNumberReactions(deps, { channel: command.channel_id, timestamp: posted.ts }, parsed.options.length);
    if (parsed.durationMs === undefined) return;
    const payload = { question: parsed.question, options: parsed.options, channelId: command.channel_id, messageTs: posted.ts };
    await schedulePollClose(deps, command.user_id, parsed.durationMs, payload);
  });
}

// Reloading pending jobs is best effort: a failure is logged and the bot carries on without the old timers.
async function reloadJobs({ ctx, scheduler }: CommandDeps): Promise<void> {
  try {
    const jobs = await ctx.site.listJobs();
    for (const job of jobs) scheduler.schedule(job);
    ctx.log.info("jobs.loaded", { count: jobs.length });
  } catch {
    ctx.log.warn("jobs.load_failed");
  }
}

const mod: BotModule = {
  name: "tools",
  async register(app, ctx) {
    const client = app.client as unknown as PollClient;
    const scheduler: Scheduler = createScheduler({
      run: (job) => runJob(client, ctx, job),
      timers: realTimers,
      log: ctx.log,
    });
    const limiter = createWindowLimiter({ limit: COMMANDS_PER_MINUTE, windowMs: 60_000 });
    const deps: CommandDeps = { ctx, client, scheduler, limiter };
    for (const spec of TIMED_COMMANDS) registerTimedCommand(app, deps, spec);
    registerPollCommand(app, deps);
    // Registered first so commands are live at once.
    await reloadJobs(deps);
  },
};

export default mod;
