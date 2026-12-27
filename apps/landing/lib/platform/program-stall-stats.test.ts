import { describe, expect, test } from "bun:test";
import { STALL_DAYS, stallStep } from "./program-stall-stats";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const row = (ownerId: string, track: string | null, days: number) => ({ ownerId, track, since: ago(days) });

describe("where projects stall", () => {
  test("counts from the stall limit, with the median wait per track", () => {
    const step = stallStep([row("a", "Tools", STALL_DAYS), row("b", "Tools", 20), row("c", "Tools", 30), row("d", "Tools", STALL_DAYS - 1)], NOW);
    expect(step).toEqual({ count: 3, medianDays: 20, tracks: [{ track: "Tools", count: 3, medianDays: 20 }] });
  });

  test("withholds a step resting on fewer than three builders", () => {
    expect(stallStep([row("a", "Tools", 20), row("a", "Tools", 20), row("a", "Tools", 20), row("b", "Tools", 20)], NOW)).toEqual({ count: null, medianDays: null, tracks: [] });
    expect(stallStep([], NOW)).toEqual({ count: 0, medianDays: null, tracks: [] });
  });

  test("merges small tracks so none can be worked out from the total", () => {
    const tools = ["a", "b", "c", "d"].map((id) => row(id, "Tools", 20));
    const systems = ["e", "f", "g"].map((id) => row(id, "Systems", 30));
    const step = stallStep([...tools, ...systems, row("h", null, 40)], NOW);
    expect(step.count).toBe(8);
    expect(step.tracks.map((t) => [t.track, t.count])).toEqual([["Tools", 4], ["Other tracks", 4]]);
  });
});
