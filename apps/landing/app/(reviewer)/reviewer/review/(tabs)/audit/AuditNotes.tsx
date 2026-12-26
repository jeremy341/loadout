import "@/reviewer-dash/app/_ui/stacked-table.css";
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { Badge, Card, EmptyRow, EmptyState, Muted, Table, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { AuditBuilder, AuditProject, AuditReviewer } from "../AuditCells";
import {
  formatDuration,
  formatHours,
  hasText,
  noteSections,
  noteToBuilder,
  unstructuredNote,
  verdictBadge,
  type AuditSelection,
} from "../audit-view";
import { showsChecks } from "@/reviewer-dash/lib/reviewStats";

export function ReviewerSummaryCard({ selected }: { selected: NonNullable<AuditSelection["selected"]> }) {
  const { label, summary } = selected;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <strong>{label}</strong>
        <Muted>{summary.reviews} {summary.reviews === 1 ? "review" : "reviews"} · {formatHours(summary.approvedHours)} approved · {formatHours(summary.claimedHours)} claimed</Muted>
        {Object.entries(summary.byVerdict).map(([key, count]) => {
          const badge = verdictBadge(key);
          return <Badge key={key} tone={badge.tone}>{badge.label} ({count})</Badge>;
        })}
      </div>
    </Card>
  );
}

export function ReviewerTable({ rows }: { rows: ReviewAuditRow[] }) {
  return (
    <Card padding="flush">
      <div className="stk">
        <Table headers={["Project", "Date", "Builder", "Verdict", "Claimed", "Approved", "Review time", "Note"]}>
          {rows.map((row) => {
            const badge = verdictBadge(row.verdict);
            return (
              <tr key={row.id} className="align-top">
                <td><AuditProject row={row} /></td>
                <td className="whitespace-nowrap" data-label="Date">{formatDateTime(row.created_at)}</td>
                <td data-label="Builder"><AuditBuilder row={row} /></td>
                <td data-label="Verdict"><Badge tone={badge.tone}>{badge.label}</Badge></td>
                <td data-label="Claimed">{formatHours(row.claimed_hours)}</td>
                <td data-label="Approved">{formatHours(row.approved_hours)}</td>
                <td data-label="Review time">{showsChecks(row) ? formatDuration(row.total_seconds) : "—"}</td>
                <td data-label="Note">{hasText(row.audit_note) ? "Yes" : "No"}</td>
              </tr>
            );
          })}
          {rows.length === 0 && <EmptyRow colSpan={8} title="No reviews" icon="history" />}
        </Table>
      </div>
    </Card>
  );
}

function NoteBlock({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <strong>{title}</strong>
      <p className="whitespace-pre-wrap break-words">{text}</p>
    </div>
  );
}

// One review a row: who, what and when, with the note itself folded away so a page of reviews can be scanned.
function NoteCard({ row, ids }: { row: ReviewAuditRow; ids: Map<string, string> }) {
  const badge = verdictBadge(row.verdict);
  const sections = noteSections(row.audit_note);
  const builderNote = noteToBuilder(row);
  const wholeNote = unstructuredNote(row, sections);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <AuditProject row={row} />
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <Muted className="text-xs">by <AuditReviewer row={row} ids={ids} />, builder <AuditBuilder row={row} /></Muted>
        <Muted className="ml-auto text-xs">{formatDateTime(row.created_at)}</Muted>
      </div>
      {/* A bare disclosure, not the boxed one: a box per row is what made this page long. */}
      <details className="mt-1">
        <summary className="hc-link w-fit cursor-pointer py-1 text-sm">Notes</summary>
        <div className="mt-2 grid gap-2">
          {row.no_fraud_score && <p className="font-bold">No fraud score was run.</p>}
          {sections.map((section) => <NoteBlock key={section.key} title={section.label} text={section.text} />)}
          {wholeNote && <p className="whitespace-pre-wrap break-words">{wholeNote}</p>}
          {builderNote && <NoteBlock title="Note to builder" text={builderNote} />}
        </div>
      </details>
    </Card>
  );
}

export function NoteCards({ rows, ids }: { rows: ReviewAuditRow[]; ids: Map<string, string> }) {
  const noted = rows.filter((row) => hasText(row.audit_note));
  if (noted.length === 0) {
    return <Card><EmptyState title="No audit notes" icon="docs">Notes appear here as reviews come in.</EmptyState></Card>;
  }
  return <>{noted.map((row) => <NoteCard key={row.id} row={row} ids={ids} />)}</>;
}
