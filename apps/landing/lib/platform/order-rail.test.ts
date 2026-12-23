import { describe, expect, test } from "bun:test";
import { orderRail, railDayText, type OrderRail } from "./order-rail";
import type { ViewOrder } from "./orders-view";
import { orderRowFromDb } from "./shop-rules";

const order = (patch: Partial<ViewOrder>): ViewOrder => ({ id: "lo-1", number: "LO-1", status: "placed", dates: { placed: "2026-11-01" }, lines: [], ...patch });
const states = (rail: OrderRail) => rail.stages.map((entry) => `${entry.label} ${entry.state}`);

describe("orderRail", () => {
  test("a moving order stands at its status, with what came before done", () => {
    const placed = orderRail(order({}));
    expect(placed.mode).toBe("moving");
    expect(placed.at).toBe(0);
    expect(states(placed)).toEqual(["Placed current", "Packed todo", "Shipped todo", "Delivered todo"]);

    const packed = orderRail(order({ status: "packed", dates: { placed: "2026-11-01", packed: "2026-11-02" } }));
    expect(packed.at).toBe(1);
    expect(states(packed)).toEqual(["Placed done", "Packed current", "Shipped todo", "Delivered todo"]);

    const shipped = orderRail(order({ status: "shipped", dates: { placed: "2026-11-01", packed: "2026-11-02", shipped: "2026-11-03" } }));
    expect(shipped.at).toBe(2);
    expect(states(shipped)).toEqual(["Placed done", "Packed done", "Shipped current", "Delivered todo"]);
    expect(shipped.stages.map(railDayText)).toEqual(["1 Nov 2026", "2 Nov 2026", "3 Nov 2026", "Not yet"]);
  });

  test("a delivered order has every stage done", () => {
    const rail = orderRail(order({ status: "delivered", dates: { placed: "2026-11-01", packed: "2026-11-02", shipped: "2026-11-03", delivered: "2026-11-09" } }));
    expect(rail.mode).toBe("delivered");
    expect(rail.at).toBe(3);
    expect(states(rail)).toEqual(["Placed done", "Packed done", "Shipped done", "Delivered done"]);
  });

  test("a grant skips packing and shipping", () => {
    const rail = orderRail(order({ status: "delivered", dates: { placed: "2026-11-01", delivered: "2026-11-04" }, tracking: { number: "HCB-1", carrier: "Grant" } }));
    expect(rail.mode).toBe("delivered");
    expect(states(rail)).toEqual(["Placed done", "Packed skipped", "Shipped skipped", "Delivered done"]);
    expect(rail.stages.map(railDayText)).toEqual(["1 Nov 2026", "Skipped", "Skipped", "4 Nov 2026"]);
  });

  test("an order with nothing to post is never said to be shipped", () => {
    const sent = orderRail(order({ status: "delivered", noParcel: true, dates: { placed: "2026-11-01", shipped: "2026-11-04", delivered: "2026-11-04" } }));
    expect(states(sent)).toEqual(["Placed done", "Packed skipped", "Shipped skipped", "Delivered done"]);
    const waiting = orderRail(order({ noParcel: true }));
    expect(states(waiting)).toEqual(["Placed current", "Packed todo", "Shipped skipped", "Delivered todo"]);
  });

  test("a delivered order without a grant never says a stage was skipped", () => {
    const rail = orderRail(order({ status: "delivered", dates: { placed: "2026-11-01", delivered: "2026-11-04" }, tracking: { number: "1Z9", carrier: "UPS" } }));
    expect(states(rail)).toEqual(["Placed done", "Packed done", "Shipped done", "Delivered done"]);
    expect(rail.stages.map(railDayText)).toEqual(["1 Nov 2026", "No date", "No date", "4 Nov 2026"]);
  });

  test("cancelled while placed stops at the first place and lists nothing it never reached", () => {
    const rail = orderRail(order({ cancelled: true, cancelledOn: "2026-11-02" }));
    expect(rail.mode).toBe("cancelled");
    expect(rail.at).toBe(0);
    expect(states(rail)).toEqual(["Placed done", "Cancelled cancelled"]);
    expect(rail.stages.map(railDayText)).toEqual(["1 Nov 2026", "2 Nov 2026"]);
  });

  test("cancelled by staff after packing stops at the second place, although the row reads as placed", () => {
    const row = orderRowFromDb({
      number: "LO-1102",
      status: "cancelled",
      totalOre: 80,
      region: null,
      createdAt: new Date("2026-11-01T10:00:00Z"),
      lines: [],
      events: [
        { status: "placed", at: new Date("2026-11-01T10:00:00Z") },
        { status: "packed", at: new Date("2026-11-02T10:00:00Z") },
        { status: "cancelled", at: new Date("2026-11-03T10:00:00Z") },
      ],
    });
    const rail = orderRail(row);
    expect(rail.at).toBe(1);
    expect(states(rail)).toEqual(["Placed done", "Packed done", "Cancelled cancelled"]);
    expect(rail.stages[2].day).toBe("3 Nov 2026");
  });

  test("a cancel with no stored day says so rather than guessing one", () => {
    const rail = orderRail(order({ cancelled: true }));
    expect(rail.stages[1].day).toBeNull();
    expect(railDayText(rail.stages[1])).toBe("No date");
  });
});
