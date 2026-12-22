// The model gate (ctx.ai): one place that decides whether a model call may happen, then makes it.
// API: createModelGate({ caller, config, now, log, lanes? }) -> ModelGate (contracts/model.ts).
// Checks run in this order and the first refusal wins: disabled (no caller), too_large
// (system plus prompt over MAX_REQUEST_CHARS), budget (the day's
// tokens left cannot cover this call's estimate), user_limit (requests per hour across lanes),
// channel_limit (per-lane requests per hour in one channel), lane_limit (per-lane requests per hour in total).
// Only when every check passes are the windows charged, and the estimated tokens are held in the same tick, before the call is
// awaited, so calls in flight cannot all pass the budget check against the same unspent tokens. The real count replaces the hold.
// With no caller the gate is disabled, so callers never null-check. A call never throws and nothing it logs holds message text.
// The recap lane (channel recap, W2.5) is capped per channel and counts against each person's hour.
import { DEFAULT_DAILY_TOKEN_BUDGET, DEFAULT_USER_REQUESTS_PER_HOUR, HOUR_MS, createDailyBudget, createWindowLimiter, type BudgetHold, type WindowLimiter } from "../limits";
import type { ModelDenied, ModelGate, ModelLane, ModelOutcome, ModelRequest } from "../contracts/model";
import type { Logger } from "../types";
import { ModelError, type AnthropicCaller } from "./anthropic";

export type LanePolicy = {
  // Whether a call in this lane counts against the person's hourly limit.
  countsForUser: boolean;
  // Requests per hour in one channel for this lane, or null for no channel cap.
  channelPerHour: number | null;
  // Requests per hour in this lane across everyone, or null for none. A ceiling for lanes with no person to limit.
  laneWidePerHour: number | null;
};

// The docs lane is for retrieval answers made for a request that desk or ask already counted, so no person is limited there; it has a
// lane-wide ceiling instead, so a caller that passes no asker cannot run it without bound.
// The recap lane is requested by people, so it counts against each person's hour, and its channel cap is the number of recaps a
// channel can get in an hour (a proposal for the owner to confirm). Its lane-wide ceiling is a backstop across channels.
// The style lane is one scheduled run for the training channel (about four a day at most), not a person's request, so no person is
// limited there; its lane-wide ceiling of two an hour is the low backstop against a loop.
// The summary lane (W2.6) is one summary per channel per day, or one per ten minutes a channel on request. A summary is up to five calls
// (four parts and a merge), so the lane-wide ceiling of 60 an hour is about twelve summaries an hour across every channel: enough for
// the midnight run over several channels, and a backstop against a loop. No person is limited here.
export const DEFAULT_LANES: Readonly<Record<ModelLane, LanePolicy>> = {
  desk: { countsForUser: true, channelPerHour: 120, laneWidePerHour: null },
  ask: { countsForUser: true, channelPerHour: null, laneWidePerHour: null },
  docs: { countsForUser: false, channelPerHour: null, laneWidePerHour: 300 },
  advise: { countsForUser: true, channelPerHour: null, laneWidePerHour: null },
  recap: { countsForUser: true, channelPerHour: 12, laneWidePerHour: 60 },
  style: { countsForUser: false, channelPerHour: null, laneWidePerHour: 2 },
  summary: { countsForUser: false, channelPerHour: null, laneWidePerHour: 60 },
  // A conversation reply counts against the person who asked (or who was answered when joining in), with a cap per channel so one
  // busy channel cannot use the day's budget. The join-in decision and the memory note are the bot's own choices, so no person is
  // limited there; each has a channel or lane-wide ceiling as the backstop.
  chat: { countsForUser: true, channelPerHour: 60, laneWidePerHour: null },
  chime: { countsForUser: false, channelPerHour: 30, laneWidePerHour: 300 },
  memory: { countsForUser: false, channelPerHour: null, laneWidePerHour: 200 },
  // A fun fact counts against the person who asked, with a lane-wide ceiling so the command cannot eat the day's budget.
  funfact: { countsForUser: true, channelPerHour: null, laneWidePerHour: 120 },
  // A roast counts against the person who asked, with a channel cap so one channel is not flooded.
  roast: { countsForUser: true, channelPerHour: 20, laneWidePerHour: 120 },
  slang: { countsForUser: true, channelPerHour: null, laneWidePerHour: 120 },
  // The search decision is the bot's own step before a DM reply; the reply itself counts against the person in the chat lane.
  search: { countsForUser: false, channelPerHour: null, laneWidePerHour: 300 },
};

export type GateConfig = {
  aiDailyTokenBudget?: number;
  aiUserRequestsPerHour?: number;
};

export type GateDeps = {
  // Null when there is no API key: the gate is then disabled.
  caller: AnthropicCaller | null;
  config: GateConfig;
  now(): number;
  log: Logger;
  lanes?: Partial<Record<ModelLane, LanePolicy>>;
};

const LANE_KEY = "all";
// Callers cap what a person adds long before this. It is the backstop that keeps any single call from costing a large share of a day.
export const MAX_REQUEST_CHARS = 40_000;
// Characters per token for the estimate; deliberately pessimistic so the hold is at least what the call will cost.
const CHARS_PER_TOKEN = 3;

export function estimateTokens(request: Pick<ModelRequest, "system" | "prompt" | "maxTokens">): number {
  return Math.ceil((request.system.length + request.prompt.length) / CHARS_PER_TOKEN) + request.maxTokens;
}

// What the checks read and a charged call writes.
type GateState = {
  deps: GateDeps;
  lanes: Record<ModelLane, LanePolicy>;
  budget: ReturnType<typeof createDailyBudget>;
  userWindow: WindowLimiter;
  windowFor(kind: "channel" | "lane", lane: ModelLane): WindowLimiter | null;
};

type Check = (state: GateState, request: ModelRequest, nowMs: number) => ModelDenied | null;

// One window per (kind, lane), created on first use: "channel" windows are keyed by channel id, "lane" windows by a fixed key.
function laneWindows(lanes: GateState["lanes"]): GateState["windowFor"] {
  const windows = new Map<string, WindowLimiter>();
  return (kind, lane) => {
    const limit = kind === "channel" ? lanes[lane].channelPerHour : lanes[lane].laneWidePerHour;
    if (limit === null) return null;
    const id = `${kind}:${lane}`;
    let window = windows.get(id);
    if (!window) {
      window = createWindowLimiter({ limit, windowMs: HOUR_MS });
      windows.set(id, window);
    }
    return window;
  };
}

function createState(deps: GateDeps): GateState {
  const lanes = { ...DEFAULT_LANES, ...deps.lanes };
  return {
    deps,
    lanes,
    budget: createDailyBudget(deps.config.aiDailyTokenBudget ?? DEFAULT_DAILY_TOKEN_BUDGET),
    userWindow: createWindowLimiter({ limit: deps.config.aiUserRequestsPerHour ?? DEFAULT_USER_REQUESTS_PER_HOUR, windowMs: HOUR_MS }),
    windowFor: laneWindows(lanes),
  };
}

function userKey(state: GateState, request: ModelRequest): string | null {
  return state.lanes[request.lane].countsForUser ? request.userId : null;
}

const disabled: Check = (state) => (state.deps.caller ? null : "disabled");
const tooLarge: Check = (_state, r) => (r.system.length + r.prompt.length > MAX_REQUEST_CHARS ? "too_large" : null);
const overBudget: Check = (state, r, t) => (state.budget.remaining(new Date(t)) >= estimateTokens(r) ? null : "budget");
const overUserLimit: Check = (state, r, t) => {
  const key = userKey(state, r);
  return key !== null && !state.userWindow.has(key, t) ? "user_limit" : null;
};
const overChannelLimit: Check = (state, r, t) => (state.windowFor("channel", r.lane)?.has(r.channelId, t) === false ? "channel_limit" : null);
const overLaneLimit: Check = (state, r, t) => (state.windowFor("lane", r.lane)?.has(LANE_KEY, t) === false ? "lane_limit" : null);

// In the order the header describes: the first refusal wins.
const CHECKS: readonly Check[] = [disabled, tooLarge, overBudget, overUserLimit, overChannelLimit, overLaneLimit];

function firstRefusal(state: GateState, request: ModelRequest, nowMs: number): ModelDenied | null {
  for (const check of CHECKS) {
    const reason = check(state, request, nowMs);
    if (reason) return reason;
  }
  return null;
}

function charge(state: GateState, request: ModelRequest, nowMs: number): BudgetHold {
  const key = userKey(state, request);
  if (key !== null) state.userWindow.take(key, nowMs);
  state.windowFor("channel", request.lane)?.take(request.channelId, nowMs);
  state.windowFor("lane", request.lane)?.take(LANE_KEY, nowMs);
  return state.budget.reserve(new Date(nowMs), estimateTokens(request));
}

async function send({ deps, budget }: GateState, caller: AnthropicCaller, request: ModelRequest, held: BudgetHold): Promise<ModelOutcome> {
  try {
    const reply = await caller({ system: request.system, prompt: request.prompt, maxTokens: request.maxTokens, model: request.model });
    // A caller that reports a count that is not a finite number is charged the estimate, so the day's budget cannot become NaN.
    budget.settle(new Date(deps.now()), held, Number.isFinite(reply.tokens) ? reply.tokens : held.tokens);
    return { ok: true, text: reply.text, tokens: reply.tokens };
  } catch (err) {
    budget.settle(new Date(deps.now()), held, 0);
    deps.log.warn("model.failed", { lane: request.lane, code: err instanceof ModelError ? err.message : "unknown" });
    return { ok: false, reason: "error" };
  }
}

export function createModelGate(deps: GateDeps): ModelGate {
  const state = createState(deps);
  return {
    enabled: () => deps.caller !== null,
    tokensUsedToday: () => state.budget.used(new Date(deps.now())),
    async call(request) {
      const nowMs = deps.now();
      const refusal = firstRefusal(state, request, nowMs);
      if (refusal || !deps.caller) {
        deps.log.debug("model.denied", { lane: request.lane, reason: refusal ?? "disabled" });
        return { ok: false, reason: refusal ?? "disabled" };
      }
      const held = charge(state, request, nowMs);
      return send(state, deps.caller, request, held);
    },
  };
}
