import { describe, expect, test } from "bun:test";
import { codingBars, longestDay, shareSlices, spreadSeconds } from "./hackatimeCharts";
import type { HackatimeDayEvidence } from "./hackatimeEvidence";

const day = (at: string, seconds: number, flagged = false): HackatimeDayEvidence => ({ day: at, seconds, flags: flagged ? [{ kind: "suspicious", seconds }] : [] });

describe("breakdown slices", () => {
  test("longest first, shares from the seconds, and nothing for rows without a name or time", () => {
    const slices = shareSlices([{ name: "CSS", seconds: 100 }, { name: " Rust ", seconds: 300 }, { name: "", seconds: 50 }, { name: "Go", seconds: 0 }, { name: "C", seconds: Number.NaN }]);
    expect(slices).toEqual([{ label: "Rust", value: 300, percent: 75 }, { label: "CSS", value: 100, percent: 25 }]);
    expect(shareSlices([])).toEqual([]);
  });

  test("rows past six fold into one Other slice, and the shares still add up to 100", () => {
    const slices = shareSlices(Array.from({ length: 9 }, (_, n) => ({ name: `L${n}`, seconds: 100 - n })));
    expect(slices).toHaveLength(7);
    expect(slices.at(-1)).toMatchObject({ label: "Other (3)", value: 94 + 93 + 92 });
    expect(slices.reduce((sum, slice) => sum + slice.percent, 0)).toBeCloseTo(100);
  });
});

describe("coding bars", () => {
  test("a bar for every day between the first and the last, gaps included, with flagged time apart", () => {
    const { unit, bars } = codingBars([day("2026-11-03", 7200, true), day("2026-10-31", 3600), day("2026-11-05", 0)]);
    expect(unit).toBe("day");
    expect(bars.map((bar) => [bar.start, bar.seconds, bar.flaggedSeconds])).toEqual([
      ["2026-10-31", 3600, 0], ["2026-11-01", 0, 0], ["2026-11-02", 0, 0], ["2026-11-03", 7200, 7200],
    ]);
  });

  test("a range over 60 days is drawn by week and keeps every second", () => {
    const { unit, bars } = codingBars([day("2026-08-01", 60), day("2026-08-07", 60), day("2026-08-08", 60), day("2026-09-30", 60, true)]);
    expect(unit).toBe("week");
    expect(bars).toHaveLength(9);
    expect(bars[0]).toEqual({ start: "2026-08-01", end: "2026-08-07", seconds: 120, flaggedSeconds: 0 });
    expect(bars.reduce((sum, bar) => sum + bar.seconds, 0)).toBe(240);
    expect(bars.at(-1)?.flaggedSeconds).toBe(60);
  });

  test("60 days is still by day, 61 is by week, and no coded day draws nothing", () => {
    expect(codingBars([day("2026-08-01", 1), day("2026-09-29", 1)])).toMatchObject({ unit: "day", bars: { length: 60 } });
    expect(codingBars([day("2026-08-01", 1), day("2026-09-30", 1)]).unit).toBe("week");
    expect(codingBars([day("2026-08-01", 0)]).bars).toEqual([]);
  });
});

test("the longest day is the first of equals, and none without time", () => {
  expect(longestDay([day("2026-08-01", 5), day("2026-08-02", 9), day("2026-08-03", 9)])?.day).toBe("2026-08-02");
  expect(longestDay([day("2026-08-01", 0)])).toBeNull();
});

test("sample time is spread by weight and adds up exactly", () => {
  expect(spreadSeconds(100, [1, 1, 1])).toEqual([33, 34, 33]);
  expect(spreadSeconds(100, [0, 0])).toEqual([0, 0]);
});
