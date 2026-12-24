// Pure selection and formatting for the owner-only Reviewer log and Audit notes tabs.
// A page reads the audit batch once; everything below turns that batch and the
// query into the rows and filter state it draws.
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import type { AuditHeader } from "@/reviewer-dash/lib/auditNote";
import { parseAuditNote } from "@/reviewer-dash/lib/auditNote";
import { slackIdFromLabel } from "@/reviewer-dash/lib/reviewStats";
import { staffName } from "@/reviewer-dash/lib/staffName";
import {
  parseAuditSort,
  parseSortDir,
  sortAudits,
  summarizeAudits,
  type AuditSortKey,
  type ReviewerSummary,
  type SortDir,
} from "@/reviewer-dash/lib/auditReviewerView";
import type { Tone } from "@/reviewer-dash/app/_ui/ui";
import { queryValue, type Query } from "./queue-view";

export const AUDIT_PATH = "/review/audit";

/** How many of the newest audits the everyone view reads. */
export const EVERYONE_LIMIT = 200;

export const SECTION_LABEL: Record<AuditHeader, string> = {
  "TECHNICAL FEATURES": "Technical features",
  "DEFLATION REASON": "Deflation reason",
  "AGE JUSTIFICATION": "Age justification",
  NOTES: "Additional notes",
};

export const SORT_LABEL: Record<AuditSortKey, string> = {
  date: "Date",
  hours: "Approved hours",
  claimed: "Claimed hours",
  time: "Time spent reviewing",
  project: "Project name",
  verdict: "Verdict",
};

const VERDICTS: Record<string, { label: string; tone: Tone }> = {
  approved: { label: "Approved", tone: "success" },
  first_pass_approved: { label: "Approved (1st pass)", tone: "success" },
  reverted: { label: "Reverted", tone: "info" },
  needs_changes: { label: "Sent back", tone: "warning" },
  banned: { label: "Banned", tone: "danger" },
  first_pass_banned: { label: "Ban proposed", tone: "danger" },
  ban_overturned: { label: "Ban overturned", tone: "info" },
  sent_back: { label: "Sent back to first pass", tone: "info" },
  unshipped: { label: "Unshipped", tone: "info" },
  ban_lifted: { label: "Ban lifted", tone: "info" },
  hours_corrected: { label: "Hours corrected", tone: "warning" },
};

export function verdictBadge(verdict: string): { label: string; tone: Tone } {
  const known = VERDICTS[verdict];
  return { label: known?.label ?? verdict, tone: known?.tone ?? "neutral" };
}

export function formatHours(value: number | string | null) {
  return value == null || !Number.isFinite(Number(value)) ? "—" : `${Math.round(Number(value) * 100) / 100}h`;
}

export function formatDuration(seconds: number) {
  const rounded = Math.round(seconds);
  return rounded < 60 ? `${rounded}s` : `${Math.floor(rounded / 60)}m ${rounded % 60}s`;
}

export function hasText(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

export type ReviewerEntry = { label: string; count: number };

/** Reviewers who left at least one audit, keyed by Slack id, with their name and review count. */
export function reviewerDirectory(audits: readonly ReviewAuditRow[]): Map<string, ReviewerEntry> {
  const reviewers = new Map<string, ReviewerEntry>();
  for (const audit of audits) {
    const id = slackIdFromLabel(audit.reviewer);
    const entry = id ? reviewers.get(id) : undefined;
    if (entry) entry.count++;
    else if (id) reviewers.set(id, { label: staffName(audit.reviewer), count: 1 });
  }
  return reviewers;
}

export function reviewerOptions(reviewers: Map<string, ReviewerEntry>): [string, ReviewerEntry][] {
  return [...reviewers].sort((a, b) => a[1].label.localeCompare(b[1].label));
}

export type AuditFilters = { reviewer: string; sort: AuditSortKey; dir: SortDir };

export type AuditSelection = {
  filters: AuditFilters;
  reviewerOptions: [string, ReviewerEntry][];
  selected: { label: string; summary: ReviewerSummary } | null;
  /** One reviewer: every review they made, sorted. Everyone: the latest audits that carry a note, newest first. */
  rows: ReviewAuditRow[];
};

/** Everything the Audit notes tab draws, from the newest-first audit batch and the query. Rows are not yet paged. */
export function selectAudits(audits: ReviewAuditRow[], params: Query): AuditSelection {
  const sort = parseAuditSort(queryValue(params.sort));
  const dir = parseSortDir(queryValue(params.dir));
  const reviewers = reviewerDirectory(audits);
  const requested = queryValue(params.reviewer) ?? "";
  const reviewer = reviewers.get(requested);
  const own = reviewer ? audits.filter((audit) => slackIdFromLabel(audit.reviewer) === requested) : [];
  return {
    filters: { reviewer: reviewer ? requested : "", sort, dir },
    reviewerOptions: reviewerOptions(reviewers),
    selected: reviewer ? { label: reviewer.label, summary: summarizeAudits(own) } : null,
    rows: reviewer ? sortAudits(own, sort, dir) : audits.slice(0, EVERYONE_LIMIT).filter((audit) => hasText(audit.audit_note)),
  };
}

export type NoteSection = { key: AuditHeader; label: string; text: string };

/** The audit note's non-empty sections, in the fixed header order. */
export function noteSections(auditNote: string): NoteSection[] {
  const sections = parseAuditNote(auditNote);
  return (Object.keys(SECTION_LABEL) as AuditHeader[])
    .filter((key) => hasText(sections[key]))
    .map((key) => ({ key, label: SECTION_LABEL[key], text: sections[key] }));
}

/** Repo and demo checks are not recorded for reverts. */
export function showsChecks(row: ReviewAuditRow): boolean {
  return row.verdict !== "reverted";
}

export function checkStatus(opened: boolean, seconds: number): string {
  return opened ? `opened, ${formatDuration(seconds)}` : "never opened";
}

export function noteToBuilder(row: ReviewAuditRow): string | null {
  return hasText(row.note) ? row.note : null;
}

/** An audit note with no recognised headers is shown whole. */
export function unstructuredNote(row: ReviewAuditRow, sections: readonly NoteSection[]): string | null {
  return !sections.length && hasText(row.audit_note) ? row.audit_note : null;
}

/** The hours line of a reviewer log row. A verdict that credits nothing shows the claim only. */
export function hoursLine(row: Pick<ReviewAuditRow, "claimed_hours" | "approved_hours">): string {
  if (row.approved_hours == null) return `${formatHours(row.claimed_hours)} claimed`;
  return Number(row.approved_hours) === Number(row.claimed_hours)
    ? `${formatHours(row.claimed_hours)} credited as logged`
    : `hours ${formatHours(row.claimed_hours)} to ${formatHours(row.approved_hours)}`;
}
