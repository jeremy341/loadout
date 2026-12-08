import { describe, expect, test } from "bun:test";
import { minOverlapFor, sameFacts } from "./cacheMatch";

describe("cache reuse", () => {
  test("questions that differ in a number are never the same question", () => {
    expect(sameFacts("how many hours do I need to reach level 3 in the systems track", "how many hours do I need to reach level 4 in the systems track")).toBe(false);
    expect(sameFacts("how many hours for level three", "how many hours for level four")).toBe(false);
    expect(sameFacts("how many hours for level 3", "how many hours for level 3 please")).toBe(true);
  });

  test("questions that differ in a track or programme noun are never the same question", () => {
    expect(sameFacts("hours for level 3 in the tools track", "hours for level 3 in the systems track")).toBe(false);
    expect(sameFacts("what do eras do", "what does an era do")).toBe(true);
  });

  test("longer questions need a closer match", () => {
    expect(minOverlapFor("what is ore")).toBe(0.8);
    expect(minOverlapFor("how many hours do I need for level three")).toBe(0.88);
    expect(minOverlapFor("how many hours do I need to reach level three in the systems track if I have shipped two projects already")).toBe(0.92);
  });
});
