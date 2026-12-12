import { describe, expect, test } from "bun:test";
import { coreLabel, coreModel, layerDepth, layerName } from "./core-box";

const project = (track: string | null, approvedMinutes: number) => ({ track, approvedMinutes });
const depths = (core: ReturnType<typeof coreModel>) => core.layers.map((layer) => `${layerName(layer)} ${layerDepth(layer)}`);

describe("coreModel", () => {
  test("adds the time per track and keeps the fixed track order, with untracked time last", () => {
    const core = coreModel([project("Hardware", 120), project(null, 60), project("Tools", 3000), project("Tools", 480)], 0);
    expect(depths(core)).toEqual(["Tools 58 M", "Hardware 2 M", "No track 1 M"]);
    expect(core.metres).toBe(61);
  });

  test("layers add up to the depth when part hours make a whole metre", () => {
    const core = coreModel([project("Tools", 90), project("Systems", 100), project("Compute", 80)], 0);
    expect(core.metres).toBe(4);
    expect(core.layers.map((layer) => layer.metres)).toEqual([1, 2, 1]);
  });

  test("shows a layer under one metre as under one metre, not as nothing", () => {
    const core = coreModel([project("Systems", 30)], 0);
    expect(core.metres).toBe(0);
    expect(depths(core)).toEqual(["Systems <1 M"]);
  });

  test("leaves out empty and invalid time", () => {
    const core = coreModel([project("Tools", 0), project("Systems", -60), project("Compute", Number.NaN)], -3);
    expect(core).toEqual({ metres: 0, layers: [], waitingHours: 0 });
    expect(coreModel([], Number.NaN).waitingHours).toBe(0);
  });

  test("rounds waiting hours to two places", () => {
    expect(coreModel([], 0.1 + 0.2).waitingHours).toBe(0.3);
    expect(coreModel([], 2.4999).waitingHours).toBe(2.5);
  });
});

describe("coreLabel", () => {
  test("says the depth, every layer and the waiting hours", () => {
    const core = coreModel([project("Tools", 3840), project("Systems", 840)], 7);
    expect(coreLabel(core)).toBe("Depth 78 M. Tools 64 M, Systems 14 M. 7 hours waiting for review. Open your profile.");
  });

  test("says a new builder has no approved hours", () => {
    expect(coreLabel(coreModel([], 0))).toBe("Depth 0 M. No approved hours yet. Open your profile.");
    expect(coreLabel(coreModel([], 1))).toBe("Depth 0 M. No approved hours yet. 1 hour waiting for review. Open your profile.");
  });
});
