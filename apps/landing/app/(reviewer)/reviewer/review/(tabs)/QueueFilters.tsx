import { Button, Input, NativeSelect } from "@/reviewer-dash/app/_ui/ui";
import type { ReactNode } from "react";

export function QueueFilters({
  path,
  search,
  sort,
  flags,
  canSeeFlags,
  children,
}: {
  path: string;
  search: string;
  sort: "oldest" | "newest";
  flags: boolean;
  canSeeFlags: boolean;
  children?: ReactNode;
}) {
  return (
    <form action={path} className="flex min-w-0 flex-wrap items-center gap-2">
      {children}
      <Input type="search" name="q" defaultValue={search} key={search} aria-label="Search ships" placeholder="Ship name or #" className="min-w-36 flex-1 sm:w-40 sm:flex-none" />
      <NativeSelect name="sort" defaultValue={sort} key={sort} aria-label="Sort by wait">
        <option value="oldest">Longest wait</option>
        <option value="newest">Shortest wait</option>
      </NativeSelect>
      {canSeeFlags && (
        <NativeSelect name="integrity" defaultValue={flags ? "flagged" : ""} key={String(flags)} aria-label="Integrity">
          <option value="">All integrity states</option>
          <option value="flagged">Flagged only</option>
        </NativeSelect>
      )}
      <Button type="submit" size="sm" variant="outline">Apply</Button>
    </form>
  );
}
