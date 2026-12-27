import { describe, expect, test } from "bun:test";
import { markersOn, type Mark } from "./program-markers";

const mark = (at: string): Mark => ({ kind: "event", title: at, at: new Date(at) });

describe("chart markers", () => {
  test("puts each mark in the period holding its day, for day strings and instants", () => {
    const marks = [mark("2026-12-07T23:00:00Z"), mark("2026-12-08T00:00:00Z"), mark("2026-12-20T00:00:00Z")];
    const strings = markersOn([{ from: "2026-12-01", to: "2026-12-07" }, { from: "2026-12-08", to: "2026-12-14" }], marks);
    const instants = markersOn([{ from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-08T00:00:00Z") }, { from: new Date("2026-12-08T00:00:00Z"), to: new Date("2026-12-15T00:00:00Z") }], marks);
    for (const out of [strings, instants]) {
      expect(out.map((p) => [p.index, p.marks.map((m) => m.day)])).toEqual([[0, ["2026-12-07"]], [1, ["2026-12-08"]]]);
    }
  });

  test("marks nothing when there is nothing", () => {
    expect(markersOn([{ from: "2026-12-01", to: "2026-12-01" }], [])).toEqual([]);
  });
});
