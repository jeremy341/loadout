import { expect, test } from "bun:test";
import { calculateXp } from "./xp";

test("calculates XP without inventing level thresholds", () => {
  expect(calculateXp({ hours: 4, rate: 10 })).toEqual({ value: 40, status: "available" });
  expect(calculateXp({ hours: 4, rate: null })).toEqual({ value: null, status: "unavailable" });
});

test("fractional hours follow the platform's tenth-hour and whole-XP rounding", () => {
  expect(calculateXp({ hours: 1.25, rate: 10 })).toEqual({ value: 13, status: "available" });
});
