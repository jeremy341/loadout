import { describe, expect, test } from "bun:test";
import { activity, buckets, levelBands, medianSpan, oreSeries, requisitionHoldings, retention, safeCount } from "./program-people-stats";

const NOW = new Date("2041-06-15T12:00:00.000Z");
const at = (day: string) => new Date(`2041-06-${day}T10:00:00.000Z`);

describe("program people stats sums", () => {
  test("buckets are days, or weeks for the long window, ending today", () => {
    expect(buckets(NOW, 7)).toHaveLength(7);
    expect(buckets(NOW, 90)).toHaveLength(12);
    expect(buckets(NOW, 1)).toHaveLength(1);
    // A custom length keeps a short oldest week, so the chart covers the whole range.
    expect(buckets(NOW, 45)).toHaveLength(7);
    expect(buckets(NOW, 45)[0]!.from.toISOString()).toBe("2041-05-02T00:00:00.000Z");
    expect(buckets(NOW, 7).at(-1)!.to.toISOString()).toBe("2041-06-16T00:00:00.000Z");
  });

  test("withholds counts of one and two", () => {
    expect([0, 1, 2, 3].map(safeCount)).toEqual([0, null, null, 3]);
  });

  test("splits first-time and returning builders", () => {
    const rows = activity([{ from: at("10"), to: at("12") }], [{ personId: "a", at: at("11") }, { personId: "a", at: at("11") }, { personId: "b", at: at("11") }], new Map([["a", at("11")], ["b", at("01")]]));
    expect(rows[0]).toMatchObject({ active: 2, fresh: 1, returning: 1 });
  });

  test("retention leaves out empty weeks, withholds small groups and unstarted weeks", () => {
    const people = [...["a", "b", "c", "d"].map((id) => ({ id, createdAt: at("02") })), { id: "e", createdAt: at("10") }];
    const rows = retention(people, [{ personId: "a", at: at("03") }, { personId: "a", at: at("10") }], NOW, 3);
    expect(rows.map((r) => r.size)).toEqual([4, null]);
    expect(rows[0]!.cells).toEqual([{ active: 1, share: 25 }, { active: 1, share: 25 }, null]);
    expect(rows[1]!.cells).toEqual([null, null, null]);
  });

  test("level bands use the highest track and withhold small bands", () => {
    const projects = ["a", "b", "c"].map((ownerId) => ({ ownerId, track: "Tools", approvedMinutes: 120 }));
    const bands = levelBands([...projects, { ownerId: "d", track: "Compute", approvedMinutes: 25 * 60 }, { ownerId: "e", track: null, approvedMinutes: 600 }]);
    expect(bands[0]!.count).toBe(3);
    expect(bands[1]!.count).toBeNull();
  });

  test("Ore held runs on from the opening balance", () => {
    const rows = oreSeries(
      [{ from: at("10"), to: at("11") }, { from: at("11"), to: at("12") }],
      [{ kind: "approved_hours", amountOre: 50, at: at("10") }, { kind: "shop_purchase", amountOre: -30, at: at("11") }, { kind: "shop_refund", amountOre: 10, at: at("11") }],
      100,
    );
    expect(rows.map((r) => [r.given, r.spent, r.outstanding])).toEqual([[50, 0, 150], [0, 20, 130]]);
  });

  test("a median needs three builders", () => {
    expect(medianSpan([{ personId: "a", hours: 1 }, { personId: "a", hours: 2 }, { personId: "b", hours: 3 }])).toBeNull();
    expect(medianSpan([{ personId: "a", hours: 1 }, { personId: "b", hours: 2 }, { personId: "c", hours: 9 }])).toBe(2);
  });

  test("Requisitions unused never go below zero, and small tracks are withheld", () => {
    const rows = ["a", "b", "c"].map((personId) => ({ personId, track: "Tools" as const, earned: 2, used: personId === "a" ? 3 : 0 }));
    const out = requisitionHoldings([...rows, { personId: "d", track: "Compute", earned: 1, used: 0 }]);
    expect(out.tracks[0]!.values).toEqual({ earned: 6, used: 3, unused: 4 });
    expect(out.tracks[2]!.values).toBeNull();
  });
});
