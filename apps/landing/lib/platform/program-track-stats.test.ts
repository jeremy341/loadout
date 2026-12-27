import { describe, expect, test } from "bun:test";
import { groupLines, mainTrack, OTHER, shipTrend, trackRows } from "./program-track-stats";

const at = (day: number) => new Date(Date.UTC(2026, 2, day, 12));
const line = (name: string, personId: string, quantity = 1) => ({ name, personId, quantity, orderId: `${personId}-${name}` });

describe("program track and shop sums", () => {
  test("small groups are merged, and dropped when the merge is still small", () => {
    const enough = ["a", "b", "c"].map((p) => line("Board", p, 2));
    expect(groupLines([...enough, line("Kit", "a"), line("Iron", "b"), line("Fan", "c")])).toEqual({
      rows: [{ name: "Board", orders: 3, units: 6 }, { name: OTHER, orders: 3, units: 3 }],
      hidden: false,
    });
    expect(groupLines([...enough, line("Kit", "a"), line("Iron", "a")])).toEqual({ rows: [{ name: "Board", orders: 3, units: 6 }], hidden: true });
    expect(groupLines([])).toEqual({ rows: [], hidden: false });
  });

  test("the trend ends today and sets each bucket beside the window before", () => {
    const trend = shipTrend([{ track: "Tools", submittedAt: at(14) }, { track: "Tools", submittedAt: at(7) }], ["Tools"], new Date(Date.UTC(2026, 2, 8)), new Date(Date.UTC(2026, 2, 15)), 7);
    expect(trend.buckets).toHaveLength(7);
    expect(trend.series[0]!.values).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(trend.series[0]!.previous).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  test("a main track is the one with most approved time", () => {
    expect(mainTrack([{ track: "Tools", approvedMinutes: 60 }, { track: "Compute", approvedMinutes: 90 }])).toBe("Compute");
    expect(mainTrack([{ track: "Hardware", approvedMinutes: 30 }, { track: "Tools", approvedMinutes: 30 }])).toBe("Tools");
    expect(mainTrack([{ track: "Tools", approvedMinutes: 0 }])).toBeNull();
  });

  test("a track with one or two builders shows no figures, and compares only with a big enough window", () => {
    const project = (ownerId: string, track: string, day: number, status = "approved") => ({ ownerId, track, status, createdAt: at(day), submittedAt: at(day), firstPassAt: new Date(at(day).getTime() + 7_200_000), approvedMinutes: 120 });
    const rows = trackRows(
      [project("a", "Tools", 10), project("b", "Tools", 10, "needs-changes"), project("c", "Tools", 10, "submitted"), project("a", "Tools", 2), project("d", "Systems", 10)],
      [],
      at(1),
      at(8),
      at(15),
    );
    expect(rows[0]!.values).toEqual({ created: 3, ships: 3, approved: 1, approvalRate: 50, approvedHours: 2, builders: 3, medianHours: 2 });
    expect(Object.values(rows[0]!.changes!).every((value) => value === null)).toBe(true);
    expect(rows[1]!.values).toBeNull();
    expect(rows[2]!.values).toMatchObject({ ships: 0, approvalRate: null, medianHours: null });
  });
});
