import "@/reviewer-dash/app/_ui/stacked-table.css";
import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { listReviewAudits, type ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { Badge, Card, CardHeader, EmptyRow, Muted, Table, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { AuditBuilder, AuditProject, AuditReviewer } from "../AuditCells";
import { QueuePagination } from "../QueuePagination";
import { checkStatus, formatDuration, hoursLine, noteToBuilder, verdictBadge } from "../audit-view";
import { showsChecks } from "@/reviewer-dash/lib/reviewStats";
import { paginate, type Query } from "../queue-view";
import { reviewerPlayerIds } from "../reviewerLinks";

export const metadata = { title: "Reviewer log" };
export const dynamic = "force-dynamic";

function LogRow({ row, ids }: { row: ReviewAuditRow; ids: Map<string, string> }) {
  const badge = verdictBadge(row.verdict);
  const note = noteToBuilder(row);
  return (
    <tr className="align-top">
      <td><Badge tone={badge.tone}>{badge.label}</Badge></td>
      <td className="font-bold" data-label="Reviewer"><AuditReviewer row={row} ids={ids} /></td>
      <td className="min-w-48 whitespace-normal" data-wide>
        <AuditProject row={row} />
        <div className="hc-caption text-xs">by <AuditBuilder row={row} /></div>
        {note && <div className="mt-1 whitespace-pre-wrap break-words">{note}</div>}
      </td>
      <td className="whitespace-nowrap" data-label="Checks">
        {showsChecks(row) && (
          <Muted className="block text-xs">
            Repo {checkStatus(row.repo_opened, row.repo_seconds)}<br />
            Demo {checkStatus(row.demo_opened, row.demo_seconds)}<br />
            {formatDuration(row.total_seconds)} on review<br />
            {hoursLine(row)}
          </Muted>
        )}
      </td>
      <td className="whitespace-nowrap" data-label="When"><Muted>{formatDateTime(row.created_at)}</Muted></td>
    </tr>
  );
}

export default async function ReviewerLogPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");

  const audits = await listReviewAudits(Infinity, undefined, { realNames: canSeeBuilderPII(access) });
  const pagination = paginate(audits, await searchParams);
  const ids = await reviewerPlayerIds(pagination.rows.map((audit) => audit.reviewer));

  return (
    <div className="flex flex-col gap-4">
      <p className="hc-caption max-w-2xl text-sm">
        Each verdict, whether the reviewer opened the repo and demo, the time spent and any change to the hours.
      </p>
      <Card padding="flush">
        <CardHeader title="Reviewer log" icon="history" count={audits.length} />
        <div className="stk">
          <Table headers={["Verdict", "Reviewer", "Project", "Checks", "When"]}>
            {pagination.rows.map((row) => <LogRow key={row.id} row={row} ids={ids} />)}
            {audits.length === 0 && <EmptyRow colSpan={5} title="No verdicts yet" icon="history" />}
          </Table>
        </div>
      </Card>
      <QueuePagination pagination={pagination} path="/review/log" />
    </div>
  );
}
