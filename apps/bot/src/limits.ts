// The one sliding-window limiter and the one daily token budget (replaces the copies in commands/rules.ts and chat/limits.ts).
// API: createWindowLimiter({ limit, windowMs }) -> { take(key, nowMs), has(key, nowMs), size() }
//        take records a use and returns true when the key is under the limit; has asks the same question without recording.
//      createDailyBudget(limit) -> { canSpend(now), spend(now, tokens), used(now), remaining(now), reserve(now, tokens) -> hold,
//        settle(now, hold, actual) } counted per UTC day.
// Keys that have gone quiet are dropped, so the map cannot grow without bound.
export const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_USER_REQUESTS_PER_HOUR = 20;
export const DEFAULT_DAILY_TOKEN_BUDGET = 200_000;

// A sweep runs when this many keys are tracked.
const SWEEP_AT = 1000;

export type WindowLimiter = {
  take(key: string, nowMs: number): boolean;
  has(key: string, nowMs: number): boolean;
  size(): number;
};

export function createWindowLimiter(opts: { limit: number; windowMs: number }): WindowLimiter {
  const uses = new Map<string, number[]>();
  const recentOf = (key: string, nowMs: number): number[] => (uses.get(key) ?? []).filter((t) => nowMs - t < opts.windowMs);

  function sweep(nowMs: number): void {
    for (const key of [...uses.keys()]) {
      if (recentOf(key, nowMs).length === 0) uses.delete(key);
    }
  }

  return {
    take(key, nowMs) {
      if (uses.size >= SWEEP_AT) sweep(nowMs);
      const recent = recentOf(key, nowMs);
      const allowed = recent.length < opts.limit;
      if (allowed) recent.push(nowMs);
      uses.set(key, recent);
      return allowed;
    },
    has: (key, nowMs) => recentOf(key, nowMs).length < opts.limit,
    size: () => uses.size,
  };
}

// Tokens held for a call and the UTC day they were held on, so settling after midnight does not touch the new day's hold.
export type BudgetHold = { day: string; tokens: number };

export type DailyBudget = {
  canSpend(now: Date): boolean;
  spend(now: Date, tokens: number): void;
  used(now: Date): number;
  remaining(now: Date): number;
  reserve(now: Date, tokens: number): BudgetHold;
  settle(now: Date, hold: BudgetHold, actual: number): void;
};

// Over budget the callers stay silent until the UTC day changes.
// A token count that is not a finite number (NaN, Infinity) counts as 0, so one bad value cannot make every later call refuse.
function count(tokens: number): number {
  return Number.isFinite(tokens) ? Math.max(0, tokens) : 0;
}

export function createDailyBudget(limit: number): DailyBudget {
  let day = "";
  let spent = 0;
  const roll = (now: Date): void => {
    const key = now.toISOString().slice(0, 10);
    if (key === day) return;
    day = key;
    spent = 0;
  };
  return {
    canSpend(now) {
      roll(now);
      return spent < limit;
    },
    spend(now, tokens) {
      roll(now);
      spent += count(tokens);
    },
    used(now) {
      roll(now);
      return spent;
    },
    remaining(now) {
      roll(now);
      return Math.max(0, limit - spent);
    },
    reserve(now, tokens) {
      roll(now);
      spent += count(tokens);
      return { day, tokens: count(tokens) };
    },
    // Replaces a hold with the real count. A hold from an earlier UTC day was paid on that day, so only what the call cost beyond the
    // hold is charged to today.
    settle(now, hold, actual) {
      roll(now);
      const extra = hold.day === day ? count(actual) - hold.tokens : Math.max(0, count(actual) - hold.tokens);
      spent = Math.max(0, spent + extra);
    },
  };
}
