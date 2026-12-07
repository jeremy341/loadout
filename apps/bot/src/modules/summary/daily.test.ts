import { describe, expect, test } from "bun:test";
import { createFakeModelGate, createFakeScreen, createFakeSafeguard, passThroughFilter } from "../../contracts/fakes";
import type { ModelDenied } from "../../contracts/model";
import type { DailySummary } from "../../types";
import { fakeLog } from "../_testkit";
import { createSeen } from "../safety/screening";
import { nextDailyRunAt, SUMMARY_RETRY_MS } from "./command";
import { createDailyJob, runDay, summariseAndStore, type DailyEnv } from "./daily";
import type { HistoryClient, RawMessage } from "./reader";

const CHAN = "C_SUM";
const messages: RawMessage[] = [
  { ts: "1796000100.000001", user: "U_ADA", text: "anyone tried the kite course?" },
  { ts: "1796000200.000001", user: "U_BOB", text: "yes, it was good" },
];

type HistoryCall = { oldest: string; latest: string; inclusive: boolean };

function makeSite(initial: Record<string, DailySummary> = {}) {
  const stored = new Map<string, DailySummary>(Object.entries(initial));
  const puts: { channel: string; day: string; bullets: string[] }[] = [];
  const reads: string[] = [];
  const site = {
    stored,
    puts,
    reads,
    summaryFails: false,
    putFails: false,
    async summary(channel: string, day: string): Promise<DailySummary | null> {
      reads.push(`${channel}|${day}`);
      if (site.summaryFails) throw new Error("site down");
      return stored.get(`${channel}|${day}`) ?? null;
    },
    async putSummary(channel: string, day: string, bullets: string[]): Promise<void> {
      if (site.putFails) throw new Error("site down");
      puts.push({ channel, day, bullets });
      stored.set(`${channel}|${day}`, { bullets, createdAt: "2026-12-07T00:06:00.000Z" });
    },
  };
  return site;
}

function makeEnv(options: { deny?: ModelDenied | null; history?: HistoryCall[]; reply?: string; messages?: RawMessage[]; initial?: Record<string, DailySummary> } = {}) {
  const site = makeSite(options.initial);
  const ai = createFakeModelGate({ reply: options.reply ?? "- People talked about kites", deny: options.deny ?? null });
  const client: HistoryClient = {
    conversations: {
      async history(args) {
        options.history?.push({ oldest: args.oldest, latest: args.latest, inclusive: args.inclusive });
        return { messages: [...(options.messages ?? messages)].reverse() };
      },
    },
  };
  const env: DailyEnv = {
    ai,
    botUserId: "U_BOT",
    botName: "Hannes",
    siteBaseUrl: "https://site.test",
    log: fakeLog(),
    client,
    names: async (id) => (id === "U_ADA" ? "Ada Lovelace" : "Bob Builder"),
    screen: createFakeScreen(),
    safeguard: createFakeSafeguard(),
    seen: createSeen(),
    filter: passThroughFilter,
    site,
  };
  return { env, ai, site };
}

// Timers that record each one set, so a test can fire it by hand.
function fakeTimers() {
  const queued: { fn: () => void; ms: number }[] = [];
  return {
    queued,
    timers: {
      setTimer(fn: () => void, ms: number) {
        queued.push({ fn, ms });
        return queued.length;
      },
      clearTimer() {},
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("summariseAndStore", () => {
  test("a day that is already stored is skipped, with no model call", async () => {
    const { env, ai, site } = makeEnv({ initial: { [`${CHAN}|2026-12-06`]: { bullets: ["Stored"], createdAt: "2026-12-07T00:06:00.000Z" } } });
    expect(await summariseAndStore(env, new Set(), CHAN, "2026-12-06")).toBe("skipped");
    expect(ai.calls).toEqual([]);
    expect(site.puts).toEqual([]);
  });

  test("a store that cannot be read skips the day rather than spending a model call", async () => {
    const { env, ai, site } = makeEnv();
    site.summaryFails = true;
    expect(await summariseAndStore(env, new Set(), CHAN, "2026-12-06")).toBe("skipped");
    expect(ai.calls).toEqual([]);
  });

  test("a day is stored once, with bullets only, and its window is the whole Berlin day", async () => {
    const history: HistoryCall[] = [];
    const { env, site } = makeEnv({ history });
    expect(await summariseAndStore(env, new Set(), CHAN, "2026-12-06")).toBe("stored");
    expect(site.puts).toEqual([{ channel: CHAN, day: "2026-12-06", bullets: ["People talked about kites"] }]);
    expect(history).toEqual([{ oldest: (Date.parse("2026-12-05T23:00:00.000Z") / 1000).toFixed(6), latest: (Date.parse("2026-12-06T22:59:59.999Z") / 1000).toFixed(6), inclusive: true }]);
  });

  test("an empty day, or a budget refusal, stores nothing and is skipped without a retry", async () => {
    const empty = makeEnv({ messages: [] });
    expect(await summariseAndStore(empty.env, new Set(), CHAN, "2026-12-06")).toBe("skipped");
    expect(empty.site.puts).toEqual([]);
    const budget = makeEnv({ deny: "budget" });
    expect(await summariseAndStore(budget.env, new Set(), CHAN, "2026-12-06")).toBe("skipped");
    expect(budget.site.puts).toEqual([]);
  });

  test("a model failure or a failed store is a failure, and nothing partial is kept", async () => {
    const model = makeEnv({ deny: "error" });
    expect(await summariseAndStore(model.env, new Set(), CHAN, "2026-12-06")).toBe("failed");
    expect(model.site.puts).toEqual([]);
    const store = makeEnv();
    store.site.putFails = true;
    expect(await summariseAndStore(store.env, new Set(), CHAN, "2026-12-06")).toBe("failed");
    expect(store.site.stored.size).toBe(0);
  });

  test("a day already being made is not made again at the same time", async () => {
    const { env, ai } = makeEnv();
    expect(await summariseAndStore(env, new Set([`${CHAN}|2026-12-06`]), CHAN, "2026-12-06")).toBe("skipped");
    expect(ai.calls).toEqual([]);
  });
});

describe("runDay retry", () => {
  test("a failed channel is tried once more, half an hour later, and then not again", async () => {
    const { env, ai } = makeEnv({ deny: "error" });
    const { queued, timers } = fakeTimers();
    await runDay({ env, channels: [CHAN], inFlight: new Set(), timers, now: () => Date.parse("2026-12-07T10:00:00.000Z") }, "2026-12-06");
    expect(ai.calls).toHaveLength(1);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.ms).toBe(SUMMARY_RETRY_MS);
    queued[0]?.fn();
    await settle();
    expect(ai.calls).toHaveLength(2);
    expect(queued).toHaveLength(1);
  });

  test("a budget refusal is not retried", async () => {
    const { env } = makeEnv({ deny: "budget" });
    const { queued, timers } = fakeTimers();
    await runDay({ env, channels: [CHAN], inFlight: new Set(), timers, now: () => Date.parse("2026-12-07T10:00:00.000Z") }, "2026-12-06");
    expect(queued).toEqual([]);
  });

  test("each listed channel is done in turn", async () => {
    const { env, site } = makeEnv();
    const { timers } = fakeTimers();
    await runDay({ env, channels: ["C_ONE", "C_TWO"], inFlight: new Set(), timers, now: () => 0 }, "2026-12-06");
    expect(site.puts.map((put) => put.channel)).toEqual(["C_ONE", "C_TWO"]);
  });
});

describe("createDailyJob", () => {
  test("on start it catches up the previous Berlin day, then sets the next daily run", async () => {
    const { env, site } = makeEnv();
    const { queued, timers } = fakeTimers();
    const now = Date.parse("2026-12-07T10:00:00.000Z");
    createDailyJob({ env, channels: [CHAN], inFlight: new Set(), timers, now: () => now }).start();
    await settle();
    expect(site.reads).toEqual([`${CHAN}|2026-12-06`]);
    expect(site.puts).toHaveLength(1);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.ms).toBe(nextDailyRunAt(now) - now);
  });

  test("the daily run itself stores the previous day and posts nothing", async () => {
    const { env, site } = makeEnv();
    const { queued, timers } = fakeTimers();
    const job = createDailyJob({ env, channels: [CHAN], inFlight: new Set(), timers, now: () => Date.parse("2026-12-08T00:05:00.000Z") });
    expect(await job.summariseAndStore(CHAN, "2026-12-07")).toBe("stored");
    expect(site.puts[0]?.day).toBe("2026-12-07");
    expect(queued).toEqual([]);
  });
});
