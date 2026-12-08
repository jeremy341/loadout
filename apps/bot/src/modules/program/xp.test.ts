import { expect, test } from "bun:test";
import { calculateXp } from "./xp";

test("calculates XP without inventing level thresholds", () => {
  expect(calculateXp({ hours: 4, rate: 10 })).toEqual({ value: 40, status: "available" });
  expect(calculateXp({ hours: 4, rate: null })).toEqual({ value: null, status: "unavailable" });
});
