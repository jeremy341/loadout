import { describe, expect, test } from "bun:test";
import { byTrack, change, cohorts, cohortWeeks, namedTracks, perDay, statWindow, turnaround, windowStart } from "./program-stats";

const NOW = new Date("2026-03-15T12:00:00.000Z");
const at = (value: string) => new Date(value);

describe("program stats sums", () => {
  test("the window is 7, 30 or 90 days, else 30", () => {
    expect([statWindow("7"), statWindow("90"), statWindow("14"), statWindow(undefined), statWindow(["7"])]).toEqual([7, 90, 30, 30, 30]);
    expect(windowStart(NOW, 7).toISOString()).toBe("2026-03-09T00:00:00.000Z");
  });

  test("per day fills the empty days and leaves out what is outside the window", () => {
    const rows = perDay([at("2026-03-08T23:59:00Z"), at("2026-03-09T00:00:00Z"), at("2026-03-15T01:00:00Z"), at("2026-03-15T23:00:00Z"), at("2026-03-16T00:00:00Z")], NOW, 7);
    expect(rows.map((r) => r.count)).toEqual([1, 0, 0, 0, 0, 0, 2]);
    expect(rows[0]!.day).toBe("2026-03-09");
  });

  test("tracks keep their order, and 'No track' appears only when needed", () => {
    expect(byTrack(["Tools", "Tools", "Hardware"]).map((r) => [r.track, r.count])).toEqual([["Tools", 2], ["Systems", 0], ["Compute", 0], ["Hardware", 1]]);
    expect(byTrack([null]).at(-1)).toEqual({ track: "No track", count: 1 });
  });

  test("turnaround gives the median and average, and nothing without reviews", () => {
    const row = (hours: number) => ({ submittedAt: at("2026-03-10T00:00:00Z"), firstPassAt: new Date(Date.parse("2026-03-10T00:00:00Z") + hours * 3_600_000) });
    expect(turnaround([row(1), row(2), row(9), row(20), row(-5), { submittedAt: NOW, firstPassAt: null }])).toEqual({ ships: 4, medianHours: 5.5, averageHours: 8 });
    expect(turnaround([])).toEqual({ ships: 0, medianHours: null, averageHours: null });
  });

  test("a track is named only with three builders behind it", () => {
    const ship = (track: string, ownerId: string) => ({ track, ownerId });
    expect([...namedTracks([ship("Tools", "a"), ship("Tools", "b"), ship("Tools", "c"), ship("Compute", "a"), ship("Compute", "a"), ship("Compute", "b")])]).toEqual(["Tools"]);
  });

  test("a change needs both windows", () => {
    expect([change(5, 2), change(8, 10.5), change(3, null), change(null, 3)]).toEqual([3, -2.5, null, null]);
  });

  test("signup weeks end today, newest first", () => {
    expect([cohortWeeks(7), cohortWeeks(30), cohortWeeks(90)]).toEqual([4, 5, 13]);
    const rows = cohorts([{ createdAt: at("2026-03-15T01:00:00Z"), shipped: true }, { createdAt: at("2026-03-09T00:00:00Z"), shipped: false }, { createdAt: at("2026-03-08T23:00:00Z"), shipped: true }], NOW, 2);
    expect(rows).toEqual([
      { from: "2026-03-09", to: "2026-03-15", joined: 2, shipped: 1 },
      { from: "2026-03-02", to: "2026-03-08", joined: 1, shipped: 1 },
    ]);
  });
});
