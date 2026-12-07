import { expect, test } from "bun:test";
import { levelTarget } from "./levels";

test("returns published milestone targets and refuses intermediate curves", () => {
  expect(levelTarget({ level: 20, milestones: { 15: 178, 18: 236, 20: 275 } })).toBe(275);
  expect(levelTarget({ level: 16, milestones: { 15: 178, 18: 236, 20: 275 } })).toBeNull();
});
