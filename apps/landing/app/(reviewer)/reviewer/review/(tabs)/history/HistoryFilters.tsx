import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import Link from "next/link";
import { Button, Field, NativeSelect } from "@/reviewer-dash/app/_ui/ui";
import type { AuditSortKey } from "@/reviewer-dash/lib/auditReviewerView";
import { reviewHref } from "../queue-view";
import {
  HISTORY_PATH,
  HISTORY_VIEWS,
  SORT_LABEL,
  verdictBadge,
  type HistorySelection,
} from "./history-view";

function HistoryViewNav({ selection, size }: { selection: HistorySelection; size: number }) {
  const { filters } = selection;
  return (
    <nav className="hc-segmented" aria-label="Review history views">
      <SlidingPill id="review-history" />
      {HISTORY_VIEWS.map(([key, label]) => (
        <Link key={key} href={reviewHref(HISTORY_PATH, { ...filters, view: key, size: String(size) })}
          aria-current={key === filters.view ? "page" : undefined} className="hc-segmented-item">{label}</Link>
      ))}
    </nav>
  );
}

function ReviewerSelect({ selection }: { selection: HistorySelection }) {
  return (
    <Field label="Reviewer" className="min-w-0">
      <NativeSelect className="w-full min-w-0" name="reviewer" defaultValue={selection.filters.reviewer}>
        <option value="">All reviewers</option>
        {selection.reviewerOptions.map(([id, entry]) => (
          <option key={id} value={id}>{entry.label} ({entry.count})</option>
        ))}
      </NativeSelect>
    </Field>
  );
}

function VerdictSelect({ selection }: { selection: HistorySelection }) {
  return (
    <Field label="Verdict" className="min-w-0">
      <NativeSelect className="w-full min-w-0" name="verdict" defaultValue={selection.filters.verdict}>
        <option value="">All verdicts</option>
        {selection.verdictKeys.map((key) => <option key={key} value={key}>{verdictBadge(key).label}</option>)}
      </NativeSelect>
    </Field>
  );
}

function SortSelects({ selection }: { selection: HistorySelection }) {
  return (
    <>
      <Field label="Sort by" className="min-w-0">
        <NativeSelect className="w-full min-w-0" name="sort" defaultValue={selection.filters.sort}>
          {(Object.keys(SORT_LABEL) as AuditSortKey[]).map((key) => <option key={key} value={key}>{SORT_LABEL[key]}</option>)}
        </NativeSelect>
      </Field>
      <Field label="Order" className="min-w-0">
        <NativeSelect className="w-full min-w-0" name="dir" defaultValue={selection.filters.dir}>
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </NativeSelect>
      </Field>
    </>
  );
}

function HistoryFilterForm({ selection, size }: { selection: HistorySelection; size: number }) {
  return (
    <form action={HISTORY_PATH} key={JSON.stringify(selection.filters)} className="grid w-full min-w-0 grid-cols-2 items-end gap-2 sm:flex sm:w-auto sm:flex-wrap">
      <input type="hidden" name="view" value={selection.filters.view} />
      <input type="hidden" name="size" value={size} />
      <ReviewerSelect selection={selection} />
      <VerdictSelect selection={selection} />
      <SortSelects selection={selection} />
      <Button type="submit" variant="outline" size="sm">Apply</Button>
    </form>
  );
}

export function HistoryToolbar({ selection, size }: { selection: HistorySelection; size: number }) {
  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-[var(--border)] px-4 py-3">
      <HistoryViewNav selection={selection} size={size} />
      <HistoryFilterForm selection={selection} size={size} />
    </div>
  );
}
