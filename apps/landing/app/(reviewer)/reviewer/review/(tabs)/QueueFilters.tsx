import { Button, Input } from "@/reviewer-dash/app/_ui/ui";
import type { ReactNode } from "react";
import { FilterMenu, FilterOptions } from "../../fulfillment/FilterPanel";
import "../../fulfillment/desk.css";

const SORTS = [{ key: "oldest", label: "Longest wait" }, { key: "newest", label: "Shortest wait" }] as const;
const INTEGRITY = [{ key: "", label: "All integrity states" }, { key: "flagged", label: "Flagged only" }] as const;

export function QueueFilters({
  path,
  search,
  sort,
  flags,
  canSeeFlags,
  children,
  menus,
}: {
  path: string;
  search: string;
  sort: "oldest" | "newest";
  flags: boolean;
  canSeeFlags: boolean;
  children?: ReactNode;
  menus?: ReactNode;
}) {
  return (
    <form action={path} className="flex min-w-0 flex-wrap items-center gap-2">
      {children}
      <Input type="search" name="q" defaultValue={search} key={search} aria-label="Search ships" placeholder="Ship name or #" className="min-w-36 flex-1 sm:w-40 sm:flex-none" />
      {/* Ahead of the menus, so Enter in the search box presses this button. */}
      <Button type="submit" size="sm" variant="outline">Search</Button>
      {/* The key remounts the menus after a navigation, so they close and their choices follow the address. */}
      <div className="fd-menus" key={`${search}|${sort}|${flags}`}>
        {menus}
        <FilterMenu label="Sort by wait" summary={SORTS.find((option) => option.key === sort)!.label}>
          <FilterOptions name="sort" options={SORTS} selected={[sort]} />
        </FilterMenu>
        {canSeeFlags && (
          <FilterMenu label="Integrity" summary={flags ? "Flagged only" : "All"}>
            <FilterOptions name="integrity" options={INTEGRITY} selected={[flags ? "flagged" : ""]} />
          </FilterMenu>
        )}
      </div>
    </form>
  );
}
