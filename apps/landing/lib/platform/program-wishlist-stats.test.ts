import { describe, expect, test } from "bun:test";
import { demandRow } from "./program-wishlist-stats";

const saver = (ore: number) => ({ ore, price: 100 });

describe("wishlist demand", () => {
  test("bands savers by what they hold against their price", () => {
    const savers = [100, 150, 200, 75, 80, 99, 10].map(saver);
    const orders = ["a", "b", "c"].map((id) => ({ orderId: id, personId: id }));
    expect(demandRow("Scope", savers, orders)).toEqual({ name: "Scope", saved: 7, orders: 3, now: 3, close: 3 });
  });

  test("leaves out an item with too few savers and withholds small counts", () => {
    expect(demandRow("Scope", [saver(1), saver(1)], [])).toBeNull();
    expect(demandRow("Scope", [saver(100), saver(80), saver(1)], [{ orderId: "o", personId: "p" }])).toEqual({ name: "Scope", saved: 3, orders: null, now: null, close: null });
    expect(demandRow("Scope", [saver(1), saver(1), saver(1)], [])).toMatchObject({ orders: 0, now: 0, close: 0 });
  });
});
