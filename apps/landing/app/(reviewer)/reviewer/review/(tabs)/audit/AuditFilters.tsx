import { Button, Field, NativeSelect } from "@/reviewer-dash/app/_ui/ui";
import type { AuditSortKey } from "@/reviewer-dash/lib/auditReviewerView";
import { AUDIT_PATH, EVERYONE_LIMIT, SORT_LABEL, type AuditSelection } from "../audit-view";

export function AuditFilters({ selection, size }: { selection: AuditSelection; size: number }) {
  const { filters } = selection;
  return (
    <form action={AUDIT_PATH} key={JSON.stringify(filters)} className="grid w-full min-w-0 grid-cols-2 items-end gap-2 sm:flex sm:w-auto sm:flex-wrap">
      <input type="hidden" name="size" value={size} />
      <Field label="Reviewer" className="min-w-0">
        <NativeSelect className="w-full min-w-0" name="reviewer" defaultValue={filters.reviewer}>
          <option value="">Everyone (latest {EVERYONE_LIMIT})</option>
          {selection.reviewerOptions.map(([id, entry]) => <option key={id} value={id}>{entry.label} ({entry.count})</option>)}
        </NativeSelect>
      </Field>
      <Field label="Sort by" className="min-w-0">
        <NativeSelect className="w-full min-w-0" name="sort" defaultValue={filters.sort}>
          {(Object.keys(SORT_LABEL) as AuditSortKey[]).map((key) => <option key={key} value={key}>{SORT_LABEL[key]}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Order" className="min-w-0">
        <NativeSelect className="w-full min-w-0" name="dir" defaultValue={filters.dir}>
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </NativeSelect>
      </Field>
      <Button type="submit" variant="outline" size="sm">Apply</Button>
    </form>
  );
}
