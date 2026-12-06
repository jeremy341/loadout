export type Query = Record<string, string | string[] | undefined>;

export const PAGE_SIZES = [15, 20, 50, 100];

export function queryValue(value: Query[string]): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function reviewHref(path: string, query: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && value !== "") params.set(key, value);
  }
  return params.size ? `${path}?${params}` : path;
}

export function paginate<T>(rows: readonly T[], query: Query, defaultSize = 20) {
  const requestedSize = Number(queryValue(query.size) ?? queryValue(query.per));
  const size = PAGE_SIZES.includes(requestedSize) ? requestedSize : defaultSize;
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const requestedPage = Number(queryValue(query.page));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(1, requestedPage), totalPages) : 1;
  const offset = (page - 1) * size;
  const end = Math.min(offset + size, total);
  return { rows: rows.slice(offset, end), start: total ? offset + 1 : 0, end, total, page, totalPages, size };
}

export function findQueueRows<T extends { id: number | string; name: string | null }>(rows: T[], query: string, newestFirst: boolean): T[] {
  const search = query.trim().toLowerCase();
  const id = /^#?(\d+)$/.exec(search)?.[1];
  const matches = rows.filter((row) =>
    !search || (id !== undefined && String(row.id) === id) || (row.name ?? "").toLowerCase().includes(search),
  );
  return newestFirst ? matches.reverse() : matches;
}

export function secondPassView(view: Query[string], owner: boolean) {
  if (view === "bans") return owner ? "bans" : null;
  return "reviews";
}

export function legacyHistoryHref(view: "verdicts" | "notes", query: Query) {
  const { reviewer, sort, dir, verdict, page, size, per } = query;
  return reviewHref("/review/history", { reviewer, sort, dir, verdict, page, size: size ?? per, view });
}
