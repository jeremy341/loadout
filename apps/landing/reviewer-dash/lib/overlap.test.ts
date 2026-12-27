import { describe, expect, test } from "bun:test";
import { aiAfter, creditAfter, cutReason, overlapOf } from "./overlap";

const match = { hours: 6, builderHours: 6, program: "LOADOUT", title: "Old tool" };

describe("time already approved elsewhere", () => {
  test("adds up a flagged check's matches and says where", () => {
    expect(overlapOf({ status: "flagged", earlier: false, matches: [match, { hours: 2.5, builderHours: 2.5, program: "Summer", title: null }] })).toEqual({ hours: 8.5, where: "LOADOUT, Summer" });
  });
  test("nothing from a cleared check, an earlier submission's, or a match with no hours", () => {
    expect(overlapOf({ status: "cleared", earlier: false, matches: [match] })).toBeNull();
    expect(overlapOf({ status: "flagged", earlier: true, matches: [match] })).toBeNull();
    expect(overlapOf({ status: "flagged", earlier: false, matches: [{ ...match, hours: 0 }] })).toBeNull();
  });
  test("takes off only what this builder was credited for, and still names a match that was someone else's", () => {
    const theirs = { hours: 30, builderHours: 0, program: "Summer", title: null };
    expect(overlapOf({ status: "flagged", earlier: false, matches: [match, theirs] })).toEqual({ hours: 6, where: "LOADOUT" });
    expect(overlapOf({ status: "flagged", earlier: false, matches: [theirs] })).toEqual({ hours: 0, where: "Summer" });
  });
  test("the AI third applies only to what is left, so no hour is cut twice", () => {
    expect(aiAfter(9, 18, 6)).toBe(6);
    expect(creditAfter(18, 6, 6)).toBe(8);
    expect(cutReason({ claimed: 18, off: 6, where: "Summer", ai: 6 })).toBe("6h was already approved in Summer, so it is not counted again. 6h was AI-assisted and counts one third, so 8h of 12h is credited.");
    expect(cutReason({ claimed: 18, off: 0, where: "Summer", ai: 0 })).toBe("");
  });
});
