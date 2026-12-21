import { describe, expect, test } from "bun:test";
import { HOUR_MS, createDailyBudget, createWindowLimiter } from "./limits";

describe("createWindowLimiter", () => {
  test("allows up to the limit inside the window, then refuses", () => {
    const limiter = createWindowLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("a", 10)).toBe(true);
    expect(limiter.take("a", 20)).toBe(false);
  });

  test("keys are independent", () => {
    const limiter = createWindowLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("b", 0)).toBe(true);
    expect(limiter.take("a", 1)).toBe(false);
  });

  test("a use leaves the window after windowMs", () => {
    const limiter = createWindowLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("a", 999)).toBe(false);
    expect(limiter.take("a", 1000)).toBe(true);
  });

  test("has answers without recording a use", () => {
    const limiter = createWindowLimiter({ limit: 1, windowMs: HOUR_MS });
    expect(limiter.has("a", 0)).toBe(true);
    expect(limiter.has("a", 1)).toBe(true);
    expect(limiter.take("a", 2)).toBe(true);
    expect(limiter.has("a", 3)).toBe(false);
  });

  test("a refused take does not extend the window", () => {
    const limiter = createWindowLimiter({ limit: 1, windowMs: 1000 });
    limiter.take("a", 0);
    limiter.take("a", 900);
    expect(limiter.take("a", 1000)).toBe(true);
  });

  test("quiet keys are swept so the map stays bounded", () => {
    const limiter = createWindowLimiter({ limit: 1, windowMs: 1000 });
    for (let i = 0; i < 1000; i++) limiter.take(`k${i}`, 0);
    expect(limiter.size()).toBe(1000);
    limiter.take("fresh", 5000);
    expect(limiter.size()).toBe(1);
  });
});

describe("createDailyBudget with a count that is not a number", () => {
  test("NaN and Infinity count as nothing, so the budget is never poisoned", () => {
    const now = new Date("2026-12-01T10:00:00Z");
    const budget = createDailyBudget(100);
    const hold = budget.reserve(now, Number.NaN);
    budget.spend(now, Number.POSITIVE_INFINITY);
    budget.settle(now, hold, Number.NaN);
    expect(budget.used(now)).toBe(0);
    expect(budget.canSpend(now)).toBe(true);
  });
});

describe("createDailyBudget", () => {
  const day1 = new Date("2026-12-01T10:00:00Z");
  const day2 = new Date("2026-12-02T00:00:01Z");

  test("stops spending once the limit is reached", () => {
    const budget = createDailyBudget(100);
    expect(budget.canSpend(day1)).toBe(true);
    budget.spend(day1, 60);
    expect(budget.remaining(day1)).toBe(40);
    budget.spend(day1, 40);
    expect(budget.canSpend(day1)).toBe(false);
    expect(budget.used(day1)).toBe(100);
    expect(budget.remaining(day1)).toBe(0);
  });

  test("resets on the next UTC day", () => {
    const budget = createDailyBudget(10);
    budget.spend(day1, 10);
    expect(budget.canSpend(day2)).toBe(true);
    expect(budget.used(day2)).toBe(0);
  });

  test("negative spends are ignored", () => {
    const budget = createDailyBudget(10);
    budget.spend(day1, -5);
    expect(budget.used(day1)).toBe(0);
  });
});

describe("daily budget reservation", () => {
  test("reserve holds tokens at once and settle swaps the hold for the real count", () => {
    const budget = createDailyBudget(100);
    const now = new Date("2026-12-06T10:00:00Z");
    const first = budget.reserve(now, 60);
    expect(budget.used(now)).toBe(60);
    expect(budget.remaining(now)).toBe(40);
    budget.settle(now, first, 25);
    expect(budget.used(now)).toBe(25);
    budget.settle(now, budget.reserve(now, 30), 0);
    expect(budget.used(now)).toBe(25);
  });

  test("a hold settled after the UTC day rolled never drives the count below zero", () => {
    const budget = createDailyBudget(100);
    const hold = budget.reserve(new Date("2026-12-06T23:59:59Z"), 50);
    budget.settle(new Date("2026-12-07T00:00:01Z"), hold, 10);
    expect(budget.used(new Date("2026-12-07T00:00:01Z"))).toBe(0);
  });

  // The old day's hold is not taken off the new day's spending; only a cost beyond the hold is charged to the new day.
  test("a hold settled after the UTC day rolled leaves the new day's spending alone", () => {
    const budget = createDailyBudget(100);
    const late = new Date("2026-12-07T00:00:01Z");
    const old = budget.reserve(new Date("2026-12-06T23:59:58Z"), 50);
    const small = budget.reserve(new Date("2026-12-06T23:59:59Z"), 5);
    const fresh = budget.reserve(late, 40);
    budget.settle(late, old, 10);
    expect(budget.used(late)).toBe(40);
    budget.settle(late, small, 8);
    expect(budget.used(late)).toBe(43);
    budget.settle(late, fresh, 30);
    expect(budget.used(late)).toBe(33);
  });
});
