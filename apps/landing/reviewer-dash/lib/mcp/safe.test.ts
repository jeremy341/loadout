import { describe, expect, test } from "bun:test";
import { finiteNumber, isoOrNull, safeHttp, safeText } from "./safe";

// Ported from the text-guard part of Pixl's lib/mcp/safe.test.ts. The serializer tests are in tools.test.ts here.
describe("safe guards", () => {
  test("safeText strips escapes, bidi overrides and control characters, then caps", () => {
    expect(safeText("  My Game\u001b[31m\u202e  ", 100)).toBe("My Game");
    expect(safeText("a\u001b]0;title\u0007b", 100)).toBe("ab");
    expect(safeText("x\u0000y\u009fz", 100)).toBe("xyz");
    expect(safeText("line one\nline two", 100)).toBe("line one\nline two");
    expect(safeText("x".repeat(50), 10)).toBe("x".repeat(10));
    expect(safeText(null, 10)).toBe("");
  });

  test("safeHttp keeps only http and https", () => {
    expect(safeHttp("https://github.com/example/game")).toBe("https://github.com/example/game");
    expect(safeHttp("javascript:alert(1)")).toBeNull();
    expect(safeHttp("data:text/html,hi")).toBeNull();
    expect(safeHttp("")).toBeNull();
  });

  test("numbers and dates", () => {
    expect(finiteNumber("4.5")).toBe(4.5);
    expect(finiteNumber("nope", 7)).toBe(7);
    expect(isoOrNull("2026-01-02T03:04:05Z")).toBe("2026-01-02T03:04:05.000Z");
    expect(isoOrNull("not a date")).toBeNull();
    expect(isoOrNull(null)).toBeNull();
  });
});
