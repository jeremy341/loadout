import { staffName } from "@/reviewer-dash/lib/staffName";
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { TextLink } from "@/reviewer-dash/app/_ui/ui";
import { reviewerPlayerId } from "./reviewerLinks";

/** A project with no desk page is named without a link. */
export function AuditProject({ row }: { row: ReviewAuditRow }) {
  return row.on_desk === false
    ? <span className="inline-flex min-h-6 items-center font-bold">{row.project_name}</span>
    : <TextLink href={`/projects/${row.project_id}`} className="inline-flex min-h-6 items-center font-bold">{row.project_name}</TextLink>;
}

export function AuditBuilder({ row }: { row: ReviewAuditRow }) {
  return <TextLink href={`/players/${row.user_id}`} className="inline-flex min-h-6 items-center">{row.player_name}</TextLink>;
}

export function AuditReviewer({ row, ids }: { row: ReviewAuditRow; ids: Map<string, string> }) {
  const reviewerId = reviewerPlayerId(ids, row.reviewer);
  return reviewerId
    ? <TextLink href={`/players/${reviewerId}`}>{staffName(row.reviewer)}</TextLink>
    : <>{staffName(row.reviewer)}</>;
}
