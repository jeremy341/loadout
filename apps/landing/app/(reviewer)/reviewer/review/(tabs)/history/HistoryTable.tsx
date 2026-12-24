import "@/reviewer-dash/app/_ui/stacked-table.css";
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { Badge, EmptyRow, Muted, Table, TextLink, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { reviewerPlayerId } from "../reviewerLinks";
import {
  EMPTY_TITLE,
  checkStatus,
  detailsSummary,
  formatDuration,
  formatHours,
  noteSections,
  noteToBuilder,
  showsChecks,
  unstructuredNote,
  verdictBadge,
  type HistoryView,
  type HistorySelection,
} from "./history-view";

function NoteBlock({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <strong>{title}</strong>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function ReviewChecks({ row }: { row: ReviewAuditRow }) {
  return (
    <Muted className="block text-xs">
      Repo {checkStatus(row.repo_opened, row.repo_seconds)}<br />
      Demo {checkStatus(row.demo_opened, row.demo_seconds)}
    </Muted>
  );
}

function HistoryDetails({ row }: { row: ReviewAuditRow }) {
  const sections = noteSections(row.audit_note);
  const builderNote = noteToBuilder(row);
  const wholeNote = unstructuredNote(row, sections);
  return (
    <details className="whitespace-normal">
      <summary className="hc-link cursor-pointer font-bold">{detailsSummary(row)}</summary>
      <div className="mt-2 grid gap-2 break-words">
        {showsChecks(row) && <ReviewChecks row={row} />}
        {sections.map((section) => <NoteBlock key={section.key} title={section.label} text={section.text} />)}
        {builderNote && <NoteBlock title="Note to builder" text={builderNote} />}
        {wholeNote && <p className="whitespace-pre-wrap">{wholeNote}</p>}
      </div>
    </details>
  );
}

function ReviewerCell({ row, ids }: { row: ReviewAuditRow; ids: Map<string, string> }) {
  const reviewerId = reviewerPlayerId(ids, row.reviewer);
  return reviewerId
    ? <TextLink href={`/players/${reviewerId}`}>{staffName(row.reviewer)}</TextLink>
    : <>{staffName(row.reviewer)}</>;
}

function HistoryRow({ row, ids }: { row: ReviewAuditRow; ids: Map<string, string> }) {
  const badge = verdictBadge(row.verdict);
  return (
    <tr className="align-top">
      <td>
        {row.on_desk === false
          ? <span className="inline-flex min-h-6 items-center font-bold">{row.project_name}</span>
          : <TextLink href={`/projects/${row.project_id}`} className="inline-flex min-h-6 items-center font-bold">{row.project_name}</TextLink>}
        <div className="hc-caption text-xs">by <TextLink href={`/players/${row.user_id}`} className="inline-flex min-h-6 items-center">{row.player_name}</TextLink></div>
      </td>
      <td><Badge tone={badge.tone}>{badge.label}</Badge></td>
      <td data-label="Reviewer"><ReviewerCell row={row} ids={ids} /></td>
      <td className="whitespace-nowrap" data-label="Hours">
        <div>{formatHours(row.claimed_hours)} claimed</div>
        {row.approved_hours != null && <Muted>{formatHours(row.approved_hours)} approved</Muted>}
      </td>
      <td data-label="Review time">{formatDuration(row.total_seconds)}</td>
      <td className="whitespace-nowrap" data-label="When"><Muted>{formatDateTime(row.created_at)}</Muted></td>
      <td className="min-w-36 max-w-sm" data-wide><HistoryDetails row={row} /></td>
    </tr>
  );
}

export function HistoryReviewerSummary({ selected }: { selected: HistorySelection["selected"] }) {
  if (!selected) return null;
  const { label, summary } = selected;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <strong>{label}</strong>
      <Muted>{summary.reviews} {summary.reviews === 1 ? "review" : "reviews"} · {formatHours(summary.approvedHours)} approved · {formatHours(summary.claimedHours)} claimed</Muted>
      {Object.entries(summary.byVerdict).map(([key, count]) => {
        const badge = verdictBadge(key);
        return <Badge key={key} tone={badge.tone}>{badge.label} ({count})</Badge>;
      })}
    </div>
  );
}

export function HistoryTable({ rows, ids, view }: { rows: ReviewAuditRow[]; ids: Map<string, string>; view: HistoryView }) {
  return (
    <div className="stk">
      <Table headers={["Project", "Verdict", "Reviewer", "Hours", "Review time", "When", "Details"]}>
        {rows.map((row) => <HistoryRow key={row.id} row={row} ids={ids} />)}
        {!rows.length && <EmptyRow colSpan={7} title={EMPTY_TITLE[view]} icon="history" />}
      </Table>
    </div>
  );
}
