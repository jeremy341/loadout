import { describe, expect, test } from "bun:test";
import type { ModelRequest } from "../contracts/model";
import { HOUR_MS } from "../limits";
import type { Logger } from "../types";
import { ModelError, type AnthropicCall, type AnthropicCaller } from "./anthropic";
import { MAX_REQUEST_CHARS, createModelGate, estimateTokens, type GateConfig } from "./gate";

const silent: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const LEAD = "U0000000LEAD";

type Harness = { gate: ReturnType<typeof createModelGate>; calls: AnthropicCall[]; clock: { now: number }; events: string[] };

type HarnessOptions = { config?: Partial<GateConfig>; reply?: { text: string; tokens: number }; fail?: boolean; noCaller?: boolean; caller?: AnthropicCaller };

const answer = (text: string, tokens: number) => ({ text, tokens, inputTokens: tokens, outputTokens: 0, truncated: false });

// Answers at once with the scripted reply, or fails, and keeps what it was asked.
function scriptedCaller(opts: HarnessOptions, calls: AnthropicCall[]): AnthropicCaller {
  return async (call) => {
    calls.push(call);
    if (opts.fail) throw new ModelError("model_timeout");
    const reply = opts.reply ?? { text: "ok", tokens: 10 };
    return answer(reply.text, reply.tokens);
  };
}

// Leaves every call unanswered until release() is called, so several can be in flight together.
function heldCaller(tokens: number): { caller: AnthropicCaller; release(): void } {
  const waiting: (() => void)[] = [];
  const caller: AnthropicCaller = () => new Promise((resolve) => waiting.push(() => resolve(answer("ok", tokens))));
  return { caller, release: () => waiting.forEach((fn) => fn()) };
}

function harness(opts: HarnessOptions = {}): Harness {
  const calls: AnthropicCall[] = [];
  const events: string[] = [];
  const clock = { now: Date.parse("2026-12-06T10:00:00Z") };
  const note = (event: string): void => void events.push(event);
  const log: Logger = { ...silent, warn: note, debug: note };
  const gate = createModelGate({
    caller: opts.noCaller ? null : opts.caller ?? scriptedCaller(opts, calls),
    config: { safeguardLeadSlackIds: [LEAD], aiDailyTokenBudget: 100, aiUserRequestsPerHour: 3, ...opts.config },
    now: () => clock.now,
    log,
  });
  return { gate, calls, clock, events };
}

const req = (over: Partial<ModelRequest> = {}): ModelRequest => ({
  lane: "ask",
  userId: "U0000000ASK1",
  channelId: "C0000000ASK1",
  system: "sys",
  prompt: "question",
  maxTokens: 50,
  ...over,
});

type RefusalReason = Extract<Awaited<ReturnType<Harness["gate"]["call"]>>, { ok: false }>["reason"];

async function expectRefusal(gate: Harness["gate"], request: ModelRequest, reason: RefusalReason): Promise<void> {
  expect(await gate.call(request)).toEqual({ ok: false, reason });
}

describe("model gate", () => {
  test("a call returns the text and tokens, and tokens count against the day", async () => {
    const { gate } = harness();
    expect(await gate.call(req())).toEqual({ ok: true, text: "ok", tokens: 10 });
    expect(gate.tokensUsedToday()).toBe(10);
  });

  test("the request that reaches the caller holds words and settings only, never the user or channel id", async () => {
    const { gate, calls } = harness();
    await gate.call(req({ model: "m1" }));
    expect(calls[0]).toEqual({ system: "sys", prompt: "question", maxTokens: 50, model: "m1" });
    expect(JSON.stringify(calls[0])).not.toContain("U0000000ASK1");
    expect(JSON.stringify(calls[0])).not.toContain("C0000000ASK1");
  });

  test("with no caller the gate is disabled and refuses", async () => {
    const { gate } = harness({ noCaller: true });
    expect(gate.enabled()).toBe(false);
    await expectRefusal(gate, req(), "disabled");
  });

  test("without a safeguarding lead no lane reaches the model", async () => {
    const { gate, calls } = harness({ config: { safeguardLeadSlackIds: [] } });
    expect(gate.enabled()).toBe(false);
    for (const lane of ["desk", "ask", "docs"] as const) {
      await expectRefusal(gate, req({ lane }), "no_lead");
    }
    expect(calls).toHaveLength(0);
  });

  test("the daily budget stops calls until the next UTC day", async () => {
    const { gate, clock } = harness({ reply: { text: "ok", tokens: 100 }, config: { aiUserRequestsPerHour: 50 } });
    expect((await gate.call(req())).ok).toBe(true);
    await expectRefusal(gate, req(), "budget");
    clock.now += 24 * HOUR_MS;
    expect((await gate.call(req())).ok).toBe(true);
  });

  test("the per-user limit spans lanes, is per person and ends after an hour", async () => {
    const { gate, clock } = harness();
    for (const lane of ["desk", "ask", "recap"] as const) expect((await gate.call(req({ lane }))).ok).toBe(true);
    await expectRefusal(gate, req({ lane: "desk" }), "user_limit");
    expect((await gate.call(req({ userId: "U0000000ASK2" }))).ok).toBe(true);
    clock.now += HOUR_MS;
    expect((await gate.call(req())).ok).toBe(true);
  });

  test("the docs lane limits no person, but has a lane-wide hourly ceiling", async () => {
    const { gate, clock } = harness({ config: { aiUserRequestsPerHour: 1, aiDailyTokenBudget: 1_000_000 } });
    for (let i = 0; i < 300; i++) expect((await gate.call(req({ lane: "docs" }))).ok).toBe(true);
    await expectRefusal(gate, req({ lane: "docs" }), "lane_limit");
    // The ceiling is the lane's alone: another lane still works, and the lane recovers after an hour.
    expect((await gate.call(req({ lane: "ask" }))).ok).toBe(true);
    clock.now += HOUR_MS;
    expect((await gate.call(req({ lane: "docs" }))).ok).toBe(true);
  });

  test("a channel cap in a lane refuses without charging the user", async () => {
    const { gate } = harness({ config: { aiUserRequestsPerHour: 2, aiDailyTokenBudget: 100_000 } });
    const deskRequest = (n: number) => req({ lane: "desk", channelId: "C0000000BUSY", userId: `U000000USER${n}` });
    for (let i = 0; i < 120; i++) await gate.call(deskRequest(i % 60));
    // Pick a person who never asked: refused by the channel cap, so their own allowance is untouched.
    await expectRefusal(gate, deskRequest(99), "channel_limit");
    expect((await gate.call(req({ userId: "U000000USER99" }))).ok).toBe(true);
    expect((await gate.call(req({ userId: "U000000USER99" }))).ok).toBe(true);
  });

  test("a failed call is an error outcome that never throws, spends nothing, and logs a code only", async () => {
    const { gate, events } = harness({ fail: true });
    await expectRefusal(gate, req(), "error");
    expect(gate.tokensUsedToday()).toBe(0);
    expect(events).toContain("model.failed");
  });

  test("a refused call never reaches the caller", async () => {
    const { gate, calls } = harness({ config: { aiUserRequestsPerHour: 1 } });
    await gate.call(req());
    await gate.call(req());
    expect(calls).toHaveLength(1);
  });
});

describe("model gate input cap and budget reservation", () => {
  test("a request over the input ceiling is refused before it reaches the caller and charges nothing", async () => {
    const { gate, calls } = harness({ config: { aiDailyTokenBudget: 1_000_000 } });
    await expectRefusal(gate, req({ prompt: "x".repeat(MAX_REQUEST_CHARS + 1) }), "too_large");
    expect(calls).toHaveLength(0);
    expect(gate.tokensUsedToday()).toBe(0);
    expect((await gate.call(req({ prompt: "x".repeat(MAX_REQUEST_CHARS - 10) }))).ok).toBe(true);
  });

  test("estimateTokens counts input at about three characters a token plus the output allowance", () => {
    expect(estimateTokens({ system: "a".repeat(30), prompt: "b".repeat(60), maxTokens: 50 })).toBe(80);
  });

  test("calls in flight each hold their estimate, so a burst cannot overshoot the daily budget", async () => {
    const held = heldCaller(60);
    const { gate } = harness({ caller: held.caller, config: { aiDailyTokenBudget: 200, aiUserRequestsPerHour: 100 } });
    // Each call holds an estimate of 54 tokens before it is awaited: three fit in 200, the fourth does not, though nothing is spent yet.
    const first = [gate.call(req()), gate.call(req()), gate.call(req())];
    await expectRefusal(gate, req(), "budget");
    held.release();
    expect((await Promise.all(first)).every((r) => r.ok)).toBe(true);
    expect(gate.tokensUsedToday()).toBe(180);
  });

  test("a caller that reports NaN tokens is charged the estimate, and the day's budget keeps working", async () => {
    const h = harness({ reply: { text: "ok", tokens: Number.NaN }, config: { aiDailyTokenBudget: 100_000 } });
    expect((await h.gate.call(req())).ok).toBe(true);
    expect(Number.isFinite(h.gate.tokensUsedToday())).toBe(true);
    expect(h.gate.tokensUsedToday()).toBeGreaterThan(0);
    expect((await h.gate.call(req({ userId: "U0000000ASK2" }))).ok).toBe(true);
  });

  test("the hold is replaced by the real token count, and released when the call fails", async () => {
    const ok = harness({ reply: { text: "ok", tokens: 7 }, config: { aiDailyTokenBudget: 1000 } });
    await ok.gate.call(req());
    expect(ok.gate.tokensUsedToday()).toBe(7);
    const failed = harness({ fail: true, config: { aiDailyTokenBudget: 1000 } });
    await failed.gate.call(req());
    expect(failed.gate.tokensUsedToday()).toBe(0);
  });
});
