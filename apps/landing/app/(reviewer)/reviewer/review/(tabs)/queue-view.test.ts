import { describe, expect, test } from "bun:test";
import { findQueueRows, legacyHistoryHref, paginate, secondPassView } from "./queue-view";

describe("review queue views", () => {
  const rows = Array.from({ length: 51 }, (_, index) => index + 1);

  test("normalizes the page size and clamps page numbers", () => {
    expect(paginate(rows, { page: "2", size: "20" })).toMatchObject({
      start: 21, end: 40, total: 51, page: 2, totalPages: 3, size: 20,
      rows: rows.slice(20, 40),
    });
    expect(paginate(rows, { page: "999", size: "50" })).toMatchObject({
      start: 51, end: 51, page: 2, rows: [51],
    });
    expect(paginate(rows, { page: "2", per: "20" })).toMatchObject({ start: 21, size: 20 });
    expect(paginate([], { page: "-1", size: "garbage" })).toMatchObject({
      start: 0, end: 0, total: 0, page: 1, totalPages: 1, size: 20,
    });
  });

  test("searches by name or exact ship number, with newest wait first on request", () => {
    const ships = [{ id: 1, name: "Rivet" }, { id: 12, name: "Rivet box" }, { id: 20, name: "Orbits" }];
    expect(findQueueRows(ships, " #12 ", false)).toEqual([ships[1]!]);
    expect(findQueueRows(ships, " rivet ", true)).toEqual([ships[1]!, ships[0]!]);
    expect(findQueueRows(ships, "1", false)).toEqual([ships[0]!]);
  });

  test("keeps the legacy audit filters and fixes the destination view", () => {
    expect(legacyHistoryHref("notes", { reviewer: "U123456", page: "2", view: "verdicts" }))
      .toBe("/review/history?reviewer=U123456&page=2&view=notes");
    expect(legacyHistoryHref("verdicts", {})).toBe("/review/history?view=verdicts");
  });

  test("requires owner access for the merged ban proposals view", () => {
    expect(secondPassView("bans", true)).toBe("bans");
    expect(secondPassView("bans", false)).toBeNull();
    expect(secondPassView(undefined, false)).toBe("reviews");
  });
});
