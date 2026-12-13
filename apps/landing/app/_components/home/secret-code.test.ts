import { describe, expect, test } from "bun:test";
import { KONAMI, LOGO_TAPS, createSequenceMatcher, createTapCounter, isTypingTarget, secretKey } from "./secret-code";

const feed = (keys: readonly string[]) => {
  const matcher = createSequenceMatcher(KONAMI);
  return keys.map((key) => matcher.push(key));
};

describe("the Konami matcher", () => {
  test("fires on the last key of the exact sequence, once", () => {
    const results = feed(KONAMI);
    expect(results.at(-1)).toBe(true);
    expect(results.slice(0, -1).every((hit) => !hit)).toBe(true);
  });

  test("a wrong key restarts it, and the wrong key may start a new run", () => {
    expect(feed(["ArrowUp", "ArrowUp", "x", ...KONAMI]).at(-1)).toBe(true);
    expect(feed([...KONAMI.slice(0, 9), "x", "a"]).some(Boolean)).toBe(false);
  });

  test("an extra press of the first key does not lose the run", () => {
    expect(feed(["ArrowUp", ...KONAMI]).at(-1)).toBe(true);
  });

  test("starts from zero after a match", () => {
    const matcher = createSequenceMatcher(KONAMI);
    KONAMI.forEach((key) => matcher.push(key));
    expect(KONAMI.slice(1).map((key) => matcher.push(key)).some(Boolean)).toBe(false);
  });
});

describe("secretKey", () => {
  test("lower-cases letters so B and A work with Shift or Caps Lock", () => {
    expect(secretKey({ key: "B" })).toBe("b");
    expect(secretKey({ key: "a" })).toBe("a");
    expect(secretKey({ key: "ArrowUp" })).toBe("ArrowUp");
  });

  test("ignores held keys and shortcuts", () => {
    expect(secretKey({ key: "ArrowUp", repeat: true })).toBeNull();
    expect(secretKey({ key: "a", ctrlKey: true })).toBeNull();
    expect(secretKey({ key: "a", metaKey: true })).toBeNull();
    expect(secretKey({ key: "a", altKey: true })).toBeNull();
  });

  test("ignores typing in inputs, text areas, selects and editable text", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
      expect(secretKey({ key: "a", target: { tagName } })).toBeNull();
    }
    expect(secretKey({ key: "a", target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
    expect(secretKey({ key: "a", target: { tagName: "A", isContentEditable: false } })).toBe("a");
    expect(secretKey({ key: "a", target: null })).toBe("a");
  });

  test("isTypingTarget is false for ordinary elements and missing targets", () => {
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
  });
});

describe("the logo tap counter", () => {
  test("five taps within three seconds fire on the fifth", () => {
    const counter = createTapCounter(LOGO_TAPS);
    expect([0, 400, 800, 1200, 1600].map((time) => counter.tap(time))).toEqual([false, false, false, false, true]);
  });

  test("a later sixth tap does not fire again", () => {
    const counter = createTapCounter(LOGO_TAPS);
    [0, 400, 800, 1200, 1600].forEach((time) => counter.tap(time));
    expect(counter.tap(2000)).toBe(false);
  });

  test("taps spread over more than three seconds do not fire", () => {
    const counter = createTapCounter(LOGO_TAPS);
    expect([0, 1000, 2000, 3000, 4000].map((time) => counter.tap(time)).some(Boolean)).toBe(false);
  });

  test("old taps fall out of the window", () => {
    const counter = createTapCounter(LOGO_TAPS);
    [0, 100].forEach((time) => counter.tap(time));
    expect([5000, 5100, 5200, 5300].map((time) => counter.tap(time))).toEqual([false, false, false, false]);
    expect(counter.tap(5400)).toBe(true);
  });
});
