import { describe, expect, test } from "bun:test";
import { CHORD_MS, hasModifier, isLiveChord, nextRowIndex, reachableRows, resolveKey } from "./shortcutKeys";

const hrefs = new Set(["/", "/review"]);

describe("resolveKey", () => {
  test("single keys", () => {
    expect(resolveKey("/", false, false, hrefs)).toEqual({ type: "search" });
    expect(resolveKey("?", true, false, hrefs)).toEqual({ type: "help" });
    expect(resolveKey("g", false, false, hrefs)).toEqual({ type: "chord" });
    expect(resolveKey("G", true, false, hrefs)).toEqual({ type: "none" });
    expect(resolveKey("x", false, false, hrefs)).toEqual({ type: "none" });
  });
  test("a live chord goes to a reachable page, or is consumed", () => {
    expect(resolveKey("r", false, true, hrefs)).toEqual({ type: "go", href: "/review" });
    expect(resolveKey("R", false, true, hrefs)).toEqual({ type: "go", href: "/review" });
    expect(resolveKey("p", false, true, hrefs)).toEqual({ type: "none" });
    expect(resolveKey("/", false, true, hrefs)).toEqual({ type: "none" });
  });
});

test("j and k move through rows, unless a chord or shift is in play", () => {
  expect(resolveKey("j", false, false, hrefs)).toEqual({ type: "row", step: 1 });
  expect(resolveKey("k", false, false, hrefs)).toEqual({ type: "row", step: -1 });
  expect(resolveKey("J", true, false, hrefs)).toEqual({ type: "none" });
  expect(resolveKey("j", false, true, hrefs)).toEqual({ type: "none" });
  expect(resolveKey("Enter", false, false, hrefs)).toEqual({ type: "none" });
  expect([nextRowIndex(-1, -1, 3), nextRowIndex(0, 1, 3), nextRowIndex(2, 1, 3), nextRowIndex(0, -1, 3)]).toEqual([0, 1, 2, 0]);
});

describe("isLiveChord", () => {
  test("only a fresh g counts", () => {
    expect(isLiveChord(null, 0)).toBe(false);
    expect(isLiveChord({ key: "g", at: 100 }, 100 + CHORD_MS)).toBe(true);
    expect(isLiveChord({ key: "g", at: 100 }, 101 + CHORD_MS)).toBe(false);
    expect(isLiveChord({ key: "x", at: 100 }, 100)).toBe(false);
  });
});

test("hasModifier and reachableRows", () => {
  expect(hasModifier({ metaKey: false, ctrlKey: false, altKey: true })).toBe(true);
  expect(hasModifier({ metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
  expect(reachableRows(hrefs).map(([k]) => k)).toEqual(["o", "r"]);
});
