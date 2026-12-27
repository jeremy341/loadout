import { Pagination } from "@/reviewer-dash/app/_ui/ui";
import type { PageSlot } from "@/reviewer-dash/lib/paging";

// "Showing N to M of T" above the desk's pagination. An empty list says so itself, so nothing is added for it.
export function ListPager({ slot, hrefFor, className }: { slot: Omit<PageSlot, "skip">; hrefFor: (page: number) => string; className?: string }) {
  const { page, pages, per, total } = slot;
  if (total === 0) return null;
  const format = (count: number) => count.toLocaleString("en-US");
  return (
    <div className={className}>
      <p className="hc-caption mt-3 text-sm">
        Showing {format((page - 1) * per + 1)} to {format(Math.min(page * per, total))} of {format(total)}
      </p>
      <Pagination page={page} totalPages={pages} hrefFor={hrefFor} />
    </div>
  );
}
