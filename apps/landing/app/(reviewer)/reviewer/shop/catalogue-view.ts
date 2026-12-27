// Which items the staff Shop page lists: the search, the filters and the page, all read from the address so a save keeps them.
import type { StaffCatalogueItem } from "@/lib/platform/shop-admin-data";

export const PER_PAGE = 25;

export const STATUS_FILTERS = { shown: "Shown", hidden: "Hidden", personal: "For one builder", "no-link": "No price link" } as const;
export const STOCK_FILTERS = { in: "In stock", out: "Out of stock", none: "No stock row" } as const;

export type CatalogueQuery = { q: string; kind: string; status: string; stock: string; page: number };

type Raw = { q?: string; kind?: string; status?: string; stock?: string; page?: string };

export function parseCatalogueQuery(raw: Raw): CatalogueQuery {
  const one = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
  const status = one(raw.status);
  const stock = one(raw.stock);
  return {
    q: one(raw.q).slice(0, 80),
    kind: one(raw.kind),
    status: status in STATUS_FILTERS ? status : "",
    stock: stock in STOCK_FILTERS ? stock : "",
    page: Math.max(1, Number.parseInt(one(raw.page), 10) || 1),
  };
}

export const unitsLeft = (item: StaffCatalogueItem): number => item.stock.reduce((sum, row) => sum + row.units, 0);

function hasStatus(item: StaffCatalogueItem, status: string): boolean {
  if (status === "shown") return item.shown;
  if (status === "hidden") return !item.shown;
  if (status === "personal") return item.reservedFor !== null;
  if (status === "no-link") return !item.priceSourceUrl;
  return true;
}

function hasStock(item: StaffCatalogueItem, stock: string): boolean {
  if (stock === "none") return item.stock.length === 0;
  if (stock === "in") return unitsLeft(item) > 0;
  if (stock === "out") return item.stock.length > 0 && unitsLeft(item) === 0;
  return true;
}

// The search reads the name and the item's id, which is its SKU.
export function viewCatalogue(items: readonly StaffCatalogueItem[], query: CatalogueQuery) {
  const needle = query.q.toLowerCase();
  const matches = items.filter(
    (item) =>
      (item.name.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle)) &&
      (!query.kind || item.kind === query.kind) &&
      hasStatus(item, query.status) &&
      hasStock(item, query.stock),
  );
  const pages = Math.max(1, Math.ceil(matches.length / PER_PAGE));
  const page = Math.min(query.page, pages);
  const first = (page - 1) * PER_PAGE;
  return { matches: matches.length, pages, page, first, shown: matches.slice(first, first + PER_PAGE) };
}

export function catalogueHref(query: CatalogueQuery, page: number): string {
  const params = new URLSearchParams();
  for (const key of ["q", "kind", "status", "stock"] as const) if (query[key]) params.set(key, query[key]);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/shop?${search}` : "/shop";
}
