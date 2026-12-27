import { Pagination } from "@/reviewer-dash/app/_ui/ui";
import { PageSizeSelect } from "./PageSizeSelect";
import { PAGE_SIZES, paginate, reviewHref, type Query } from "./queue-view";

export function QueuePagination({
  pagination,
  path,
  filters = {},
}: {
  pagination: ReturnType<typeof paginate>;
  path: string;
  filters?: Query;
}) {
  const { page, totalPages, start, end, total, size } = pagination;
  const format = (count: number) => count.toLocaleString("en-US");
  // An empty table already says so. A list that fits the smallest page has nothing to page or resize.
  if (total === 0) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 [&>nav]:mt-0">
      <p className="hc-caption text-sm">Showing {format(start)} to {format(end)} of {format(total)}</p>
      {total > PAGE_SIZES[0] && (
        <form action={path} className="flex flex-wrap items-center gap-2">
          {Object.entries(filters).map(([key, value]) => typeof value === "string" && value
            ? <input key={key} type="hidden" name={key} value={value} />
            : null)}
          <PageSizeSelect key={size} size={size} />
        </form>
      )}
      <Pagination page={page} totalPages={totalPages} hrefFor={(n) => reviewHref(path, {
        ...filters, size: String(size), page: String(n),
      })} />
    </div>
  );
}
