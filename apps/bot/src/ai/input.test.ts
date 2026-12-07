import { describe, expect, test } from "bun:test";
import { capText, fitLines } from "./input";

describe("input caps", () => {
  test("capText cuts at the limit without leaving half a surrogate pair", () => {
    expect(capText("abcdef", 3)).toBe("abc");
    expect(capText("ab\u{1F600}", 3)).toBe("ab");
    expect(capText("short", 50)).toBe("short");
  });

  test("fitLines keeps the newest lines inside the budget and cuts long ones", () => {
    const lines = [{ text: "old ".repeat(100) }, { text: "middle" }, { text: "z".repeat(500) }];
    const fitted = fitLines(lines, 120, 100);
    expect(fitted.map((l) => l.text.length)).toEqual([14, 6, 100]);
    expect(fitted.reduce((sum, l) => sum + l.text.length, 0)).toBeLessThanOrEqual(120);
    expect(fitted.at(-1)?.text.startsWith("zzz")).toBe(true);
  });
});
