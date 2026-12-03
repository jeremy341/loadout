import type { IdeaSort, IdeaStatus } from "@/lib/platform/ideas";

// The board's address for a status, order and search. The defaults (open, newest, no search) are left out of it.
export function boardHref(status: IdeaStatus, sort: IdeaSort, query: string): string {
  const params = new URLSearchParams();
  if (status !== "open") params.set("status", status);
  if (sort !== "new") params.set("sort", sort);
  if (query) params.set("q", query);
  const search = params.toString();
  return search ? `/dashboard/ideas?${search}` : "/dashboard/ideas";
}
