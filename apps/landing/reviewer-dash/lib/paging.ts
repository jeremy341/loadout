// Paging for the desk's long lists: the total comes from a count, and only the rows of the page are read.
export const LIST_PER = 50;

export type PageSlot = { page: number; pages: number; per: number; total: number; skip: number };

// The page an address asks for, kept inside what the total allows. Anything unreadable is page 1.
export function pageSlot(requested: string | number | null | undefined, total: number, per: number = LIST_PER): PageSlot {
  const pages = Math.max(1, Math.ceil(total / per));
  const wanted = Math.trunc(Number(requested));
  const page = Number.isFinite(wanted) ? Math.min(Math.max(wanted, 1), pages) : 1;
  return { page, pages, per, total, skip: (page - 1) * per };
}

export type Paged<T> = PageSlot & { rows: T[] };

export function pageRows<T>(rows: readonly T[], requested: string | number | null | undefined, per: number = LIST_PER): Paged<T> {
  const slot = pageSlot(requested, rows.length, per);
  return { ...slot, rows: rows.slice(slot.skip, slot.skip + per) };
}
