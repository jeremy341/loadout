// The daily summary job (W2.6). At five past midnight in Berlin it summarises the previous day for each listed channel, one channel at a
// time, and stores the bullets. It posts nothing: its environment has no Slack send. It is idempotent: a day that is already stored is
// skipped, and so is a day whose stored row cannot be read. A run that fails is tried once more, after SUMMARY_RETRY_MS. A refusal for the
// budget, the lane's ceiling or an empty day ends it quietly with no retry. A stored row is written in one call, so a half-written
// summary is never kept. On startup the previous day is caught up once, the same way.
// API: createDailyJob({ env, channels, inFlight, timers, now, log }) -> { start(), summariseAndStore(channel, day) }, DailyEnv, DailySite.
import type { SiteClient, Logger, TimeoutScheduler } from "../../types";
import { addDays, berlinDayOf, dayWindow, nextDailyRunAt, SUMMARY_RETRY_MS } from "./command";
import { draftSummary, type RunEnv } from "./run";

export type DailySite = Pick<SiteClient, "summary" | "putSummary">;
export type DailyEnv = RunEnv & { site: DailySite; log: Logger };
export type JobResult = "stored" | "skipped" | "failed";
type SummaryDay = { channel: string; day: string };

export type DailyJobOptions = {
  env: DailyEnv;
  channels: readonly string[];
  // The channel and day pairs being made right now, shared with the yesterday request so the same day is never made twice at once.
  inFlight: Set<string>;
  timers: TimeoutScheduler;
  now(): number;
};

// Summarises one channel's day and stores it. "skipped" covers a stored day, an unreadable store, an empty day and a budget refusal.
export async function summariseAndStore(env: DailyEnv, inFlight: Set<string>, channel: string, day: string): Promise<JobResult> {
  const target: SummaryDay = { channel, day };
  const key = `${channel}|${day}`;
  if (inFlight.has(key)) return "skipped";
  if (await alreadyStored(env, target)) return "skipped";
  inFlight.add(key);
  try {
    return await makeAndStore(env, target);
  } finally {
    inFlight.delete(key);
  }
}

// True when the day is stored, and also when the store cannot say, so the job does not spend a model call it cannot save.
async function alreadyStored(env: DailyEnv, { channel, day }: SummaryDay): Promise<boolean> {
  try {
    return (await env.site.summary(channel, day)) !== null;
  } catch {
    env.log.warn("summary.store_unreadable");
    return true;
  }
}

async function makeAndStore(env: DailyEnv, { channel, day }: SummaryDay): Promise<JobResult> {
  const outcome = await draftSummary(env, { channel, ...dayWindow(day) });
  if (!outcome.ok) {
    env.log.info("summary.not_made", { reason: outcome.reason });
    return outcome.reason === "paused" || outcome.reason === "empty" ? "skipped" : "failed";
  }
  try {
    await env.site.putSummary(channel, day, outcome.draft.bullets);
    return "stored";
  } catch {
    env.log.warn("summary.store_failed");
    return "failed";
  }
}

// Each channel in turn. A failed channel is tried again later, once. The retry is a timer, so the next channel does not wait for it.
export async function runDay(deps: DailyJobOptions, day: string, retriesLeft = 1): Promise<void> {
  for (const channel of deps.channels) {
    await attempt(deps, { channel, day }, retriesLeft);
  }
}

async function attempt(deps: DailyJobOptions, target: SummaryDay, retriesLeft: number): Promise<void> {
  const result = await summariseAndStore(deps.env, deps.inFlight, target.channel, target.day);
  if (result !== "failed" || retriesLeft === 0) return;
  deps.timers.setTimer(() => void attempt(deps, target, retriesLeft - 1), SUMMARY_RETRY_MS);
}

// The scheduled run for the day before. The next run is set only when this one has ended, so two runs never overlap.
async function fire(deps: DailyJobOptions): Promise<void> {
  try {
    await runDay(deps, addDays(berlinDayOf(deps.now()), -1));
  } catch {
    deps.env.log.warn("summary.run_failed");
  } finally {
    schedule(deps);
  }
}

function schedule(deps: DailyJobOptions): void {
  const delay = nextDailyRunAt(deps.now()) - deps.now();
  deps.timers.setTimer(() => void fire(deps), delay);
}

// Startup: the previous day is caught up once (a stored day is skipped), then the schedule is set.
export function createDailyJob(deps: DailyJobOptions): { start(): void; summariseAndStore(channel: string, day: string): Promise<JobResult> } {
  return {
    start() {
      void runDay(deps, addDays(berlinDayOf(deps.now()), -1)).catch(() => deps.env.log.warn("summary.catch_up_failed"));
      schedule(deps);
    },
    summariseAndStore: (channel, day) => summariseAndStore(deps.env, deps.inFlight, channel, day),
  };
}
