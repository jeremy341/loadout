import { describe, expect, test } from "bun:test";
import { isLastTrack, LAST_TRACK_LABEL, memoryText, rememberedChoice, startingTrack } from "./wizard-memory";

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

describe("starting track and the last-track label", () => {
  test("the label reads Your last track", () => {
    expect(LAST_TRACK_LABEL).toBe("Your last track");
  });

  test("a remembered track is picked, and only that part is labelled", () => {
    expect(startingTrack(false, "", memoryText("Compute"))).toBe("Compute");
    const tracks = ["Tools", "Systems", "Compute", "Hardware"];
    expect(tracks.filter((track) => isLastTrack(track, "Compute"))).toEqual(["Compute"]);
  });

  test("hardware is remembered like any other track", () => {
    expect(startingTrack(false, "", memoryText("Hardware"))).toBe("Hardware");
  });

  test("with no memory, or a bad one, nothing is picked and nothing is labelled", () => {
    for (const text of [null, "", "not json", '{"track":"Poetry"}']) expect(startingTrack(false, "", text)).toBe("");
    expect(isLastTrack("Tools", null)).toBe(false);
  });

  test("a restored draft wins over the memory, even a draft with no track", () => {
    expect(startingTrack(true, "Tools", memoryText("Compute"))).toBe("Tools");
    expect(startingTrack(true, "", memoryText("Compute"))).toBe("");
  });
});
