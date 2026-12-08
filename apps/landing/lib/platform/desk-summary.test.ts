import { describe, expect, test } from "bun:test";
import { dailySeries, foldFulfillerWork, seriesStart, stageOfOrder, type CommitmentFact } from "./desk-summary";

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

const fact = (over: Partial<CommitmentFact>): CommitmentFact => ({ orderStatus: "placed", committedAt: at("2026-12-01T00:00:00Z"), doneAt: null, shippedAt: null, ...over });

describe("foldFulfillerWork", () => {
  test("no commitments means no figures", () => {
    expect(foldFulfillerWork([])).toEqual({ claimed: 0, shipped: 0, delivered: 0, inQueue: 0, avgShipSeconds: 0, lastActivity: null });
  });

  test("counts only what the fulfiller took, by the order's real status", () => {
    const work = foldFulfillerWork([
      fact({ orderStatus: "placed" }),
      fact({ orderStatus: "packed" }),
      fact({ orderStatus: "shipped", committedAt: at("2026-12-02T00:00:00Z"), shippedAt: at("2026-12-02T01:00:00Z") }),
      fact({ orderStatus: "delivered", committedAt: at("2026-12-03T00:00:00Z"), shippedAt: at("2026-12-03T03:00:00Z"), doneAt: at("2026-12-05T00:00:00Z") }),
      fact({ orderStatus: "cancelled" }),
    ]);
    expect(work).toMatchObject({ claimed: 4, shipped: 2, delivered: 1, inQueue: 2, avgShipSeconds: 7200 });
    expect(work.lastActivity?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });

  test("a shipped time before the claim is ignored rather than averaged", () => {
    const work = foldFulfillerWork([fact({ orderStatus: "shipped", committedAt: at("2026-12-03T00:00:00Z"), shippedAt: at("2026-12-02T00:00:00Z") })]);
    expect(work.avgShipSeconds).toBe(0);
  });
});

describe("stageOfOrder", () => {
  test("maps a platform order status to the desk stage word", () => {
    expect([stageOfOrder("placed"), stageOfOrder("packed"), stageOfOrder("shipped"), stageOfOrder("delivered"), stageOfOrder("cancelled")]).toEqual(["claimed", "credited", "shipped", "done", "cancelled"]);
  });
});
