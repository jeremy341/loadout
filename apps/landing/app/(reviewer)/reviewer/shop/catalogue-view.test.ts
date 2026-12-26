import { describe, expect, test } from "bun:test";
import type { StaffCatalogueItem } from "@/lib/platform/shop-admin-data";
import { catalogueHref, parseCatalogueQuery, PER_PAGE, viewCatalogue } from "./catalogue-view";

const item = (id: string, over: Partial<StaffCatalogueItem> = {}): StaffCatalogueItem => ({
  id, name: `Name ${id}`, kind: "Tools", tracks: [], baseOre: 10, limited: false, shown: true, priceSetAt: null,
  priceSourceUrl: "https://example.com", altSourceUrl: "", blurb: "", delivery: "parcel", reservedFor: null, stock: [{ option: "", units: 3 }], ...over,
});

const ids = (items: StaffCatalogueItem[], raw: Parameters<typeof parseCatalogueQuery>[0]) => viewCatalogue(items, parseCatalogueQuery(raw)).shown.map((row) => row.id);

describe("the staff shop list", () => {
  const items = [
    item("pico-w"),
    item("solder", { kind: "Lab", shown: false, stock: [{ option: "", units: 0 }] }),
    item("gift", { reservedFor: "@ada", priceSourceUrl: "", stock: [] }),
  ];

  test("searches by name or SKU and filters by category, status and stock", () => {
    expect(ids(items, { q: "NAME PICO" })).toEqual(["pico-w"]);
    expect(ids(items, { q: "o-w" })).toEqual(["pico-w"]);
    expect(ids(items, { kind: "Lab" })).toEqual(["solder"]);
    expect(ids(items, { status: "hidden" })).toEqual(["solder"]);
    expect(ids(items, { status: "personal" })).toEqual(["gift"]);
    expect(ids(items, { status: "no-link" })).toEqual(["gift"]);
    expect(ids(items, { stock: "out" })).toEqual(["solder"]);
    expect(ids(items, { stock: "none" })).toEqual(["gift"]);
    expect(ids(items, { stock: "in", status: "bogus" })).toEqual(["pico-w"]);
  });

  test("shows one page of the matches and keeps the filters in the page links", () => {
    const many = Array.from({ length: PER_PAGE + 2 }, (_, index) => item(`i${index}`));
    const view = viewCatalogue(many, parseCatalogueQuery({ page: "9" }));
    expect(view).toMatchObject({ matches: PER_PAGE + 2, pages: 2, page: 2, first: PER_PAGE });
    expect(view.shown).toHaveLength(2);
    expect(catalogueHref(parseCatalogueQuery({ q: "a b", stock: "in" }), 2)).toBe("/shop?q=a+b&stock=in&page=2");
    expect(catalogueHref(parseCatalogueQuery({}), 1)).toBe("/shop");
  });
});
