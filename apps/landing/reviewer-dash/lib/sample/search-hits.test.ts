import { describe, expect, test } from "bun:test";
import type { SearchShip } from "./people-live";
import { builderSummary, projectSearchHits } from "./search-hits";

const ship = (id: number, name: string, status: string) => ({ id, name, status, kind: "software" }) as SearchShip;
const byOwner = new Map([["p1", [ship(100012, "Parser 2", "approved"), ship(12, "Linter", "shipped")]], ["p2", [ship(100099, "Old 12 bit synth", "needs_changes")]]]);
const makers = new Map([["p1", { handle: "nib", name: "Nib Moss" }]]);
const all = () => true;
const ids = (q: string, options = {}) => projectSearchHits(byOwner, q, all, { makers, ...options }).map((hit) => hit.id);

describe("ship search", () => {
  test("a # term matches numbers only, the exact number first", () => {
    expect(ids("#12")).toEqual([12, 100012]);
    expect(ids("#")).toEqual([]);
  });

  test("reviewed ships are found and open on their project page, waiting ones on the review page", () => {
    expect(projectSearchHits(byOwner, "parser", all, { makers })).toEqual([{ id: 100012, label: "Parser 2", sub: "#100012 · Approved · by nib", href: "/projects/100012" }]);
    expect(projectSearchHits(byOwner, "linter", all)[0].href).toBe("/review/12");
  });

  test("only an owner's search finds ships by their builder", () => {
    expect(ids("nib")).toEqual([]);
    expect(ids("nib", { byMaker: true })).toEqual([12, 100012]);
  });

  test("a ship the viewer may not read stays out", () => {
    expect(projectSearchHits(byOwner, "parser", () => false)).toEqual([]);
  });

  test("a builder's line counts what waits and what is approved", () => {
    expect(builderSummary("nib", byOwner.get("p1")!)).toBe("nib · 1 in review · 1 approved");
    expect(builderSummary("nib", [])).toBe("nib");
  });
});
