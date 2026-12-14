import { describe, expect, test } from "bun:test";
import { dailySeries, seriesStart } from "./desk-summary";

const now = new Date("2026-12-08T15:30:00.000Z");
const at = (iso: string) => new Date(iso);

describe("seriesStart", () => {
  test("is midnight UTC of the first day in the window", () => {
    expect(seriesStart(3, now).toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(seriesStart(1, now).toISOString()).toBe("2026-12-08T00:00:00.000Z");
  });
});

describe("dailySeries", () => {
  test("is one point per day, oldest first, with a running total from the earlier count", () => {
    const points = dailySeries({ before: 10, dates: [at("2026-12-07T01:00:00Z"), at("2026-12-07T23:00:00Z"), at("2026-12-08T09:00:00Z")], days: 3, now });
    expect(points).toEqual([
      { date: "2026-12-06", total: 10, added: 0 },
      { date: "2026-12-07", total: 12, added: 2 },
      { date: "2026-12-08", total: 13, added: 1 },
    ]);
  });

  test("an empty window is all zeros, never a made-up shape", () => {
    const points = dailySeries({ before: 0, dates: [], days: 4, now });
    expect(points).toHaveLength(4);
    expect(points.every((point) => point.total === 0 && point.added === 0)).toBe(true);
  });
});
