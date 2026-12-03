import { describe, expect, test } from "bun:test";
import { memoryText, rememberedChoice } from "./wizard-memory";

describe("wizard memory", () => {
  test("a saved software track comes back with its kind", () => {
    expect(rememberedChoice(memoryText("Systems"))).toEqual({ kind: "software", track: "Systems" });
  });

  test("hardware comes back as hardware", () => {
    expect(rememberedChoice(memoryText("Hardware"))).toEqual({ kind: "hardware", track: "Hardware" });
  });

  test("anything missing, old or invalid is no memory", () => {
    for (const text of [null, "", "not json", "{}", '{"track":3}', '{"track":"Poetry"}', '{"track":""}']) expect(rememberedChoice(text)).toBeNull();
  });

  test("only real tracks are saved", () => {
    expect(memoryText("Poetry")).toBeNull();
    expect(memoryText("")).toBeNull();
  });
});
