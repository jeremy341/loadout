import { describe, expect, test } from "bun:test";
import { pageRows, pageSlot } from "./paging";

describe("desk list paging", () => {
  test("the total is not capped and the last page is reachable", () => {
    expect(pageSlot("25", 1201, 50)).toEqual({ page: 25, pages: 25, per: 50, total: 1201, skip: 1200 });
  });

  test("an address outside the list or unreadable stays inside it", () => {
    expect(pageSlot("99", 60, 50).page).toBe(2);
    expect(pageSlot("-1", 60, 50).page).toBe(1);
    expect(pageSlot("abc", 60, 50).page).toBe(1);
    expect(pageSlot(undefined, 0, 50)).toMatchObject({ page: 1, pages: 1, skip: 0 });
  });

  test("an in-memory list is cut to the page", () => {
    expect(pageRows([1, 2, 3, 4, 5], "2", 2).rows).toEqual([3, 4]);
  });
});
