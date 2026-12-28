import { describe, expect, test } from "bun:test";
import { towards } from "./shop-goal";

describe("towards", () => {
  test("rounds the percentage down and never passes the ends", () => {
    expect(towards(0, 490)).toEqual({ percent: 0, left: 490 });
    expect(towards(489, 490)).toEqual({ percent: 99, left: 1 });
    expect(towards(900, 490)).toEqual({ percent: 100, left: 0 });
    expect(towards(-20, 100)).toEqual({ percent: 0, left: 120 });
  });
});
