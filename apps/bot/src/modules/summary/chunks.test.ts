import { describe, expect, test } from "bun:test";
import { chunkLines, pickParts } from "./chunks";

describe("chunkLines", () => {
  test("packs whole lines in order and starts a new part when the next line would overflow", () => {
    const lines = ["a".repeat(2500), "b".repeat(2500), "c".repeat(2500), "d".repeat(2500), "e".repeat(2500)];
    const parts = chunkLines(lines, 6000);
    expect(parts.map((part) => part.length)).toEqual([2, 2, 1]);
    expect(parts.flat()).toEqual(lines);
  });

  test("an empty input has no parts, and a single short line is one part", () => {
    expect(chunkLines([])).toEqual([]);
    expect(chunkLines(["hello"])).toEqual([["hello"]]);
  });
});

describe("pickParts", () => {
  const parts = Array.from({ length: 10 }, (_, i) => [`part ${i}`]);

  test("keeps every part when there are at most four", () => {
    const three = parts.slice(0, 3);
    expect(pickParts(three)).toEqual({ parts: three, sampled: false });
  });

  test("keeps four parts spread across the day, first and last included, in day order", () => {
    const picked = pickParts(parts, 4);
    expect(picked.sampled).toBe(true);
    expect(picked.parts).toEqual([["part 0"], ["part 3"], ["part 6"], ["part 9"]]);
  });

  test("still spans the day when the count does not divide evenly", () => {
    const five = parts.slice(0, 5);
    const picked = pickParts(five, 4);
    expect(picked.parts.length).toBe(4);
    expect(picked.parts[0]).toEqual(["part 0"]);
    expect(picked.parts[3]).toEqual(["part 4"]);
  });
});
