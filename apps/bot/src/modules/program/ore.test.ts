import { expect, test } from "bun:test";
import { calculateOre } from "./ore";

test("calculates base Ore from published rate only", () => {
  expect(calculateOre({ hours: 10, rate: 10 })).toEqual({ value: 100, status: "available" });
  expect(calculateOre({ hours: 10, rate: null })).toEqual({ value: null, status: "unavailable" });
  expect(calculateOre({ hours: 10, rate: 10, eraEligible: true, eraBonusPercent: 10 })).toEqual({ value: 110, status: "available" });
  expect(calculateOre({ hours: 10, rate: 10, eraEligible: true, eraBonusPercent: null })).toEqual({ value: null, status: "unavailable" });
});

test("fractional hours follow the platform's tenth-hour and whole-Ore rounding", () => {
  expect(calculateOre({ hours: 1.25, rate: 10 })).toEqual({ value: 13, status: "available" });
});
