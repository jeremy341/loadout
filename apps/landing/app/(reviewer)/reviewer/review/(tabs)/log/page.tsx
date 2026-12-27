import "@/reviewer-dash/app/_ui/stacked-table.css";
import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { listReviewAudits, type ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { pageReviewAudits } from "@/reviewer-dash/lib/auditPage";
import { Badge, Card, CardHeader, EmptyRow, FilterBar, Muted, Table, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { AuditBuilder, AuditProject, AuditReviewer } from "../AuditCells";
import { QueuePagination } from "../QueuePagination";
import { ReviewLogViews } from "../ReviewLogViews";
import { checkStatus, formatDuration, hoursLine, noteToBuilder, verdictBadge } from "../audit-view";
import { showsChecks } from "@/reviewer-dash/lib/reviewStats";
import { pageOf, paginate, queryValue, type Query } from "../queue-view";
import { reviewerPlayerIds } from "../reviewerLinks";

export const metadata = { title: "Review log" };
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

// Without a search the database reads one page. A search matches names that are worked out from several tables, so it reads the lot.
async function logPage(q: string, params: Query, realNames: boolean) {
  if (!q) {
    let pagination = pageOf(0, params);
    const read = await pageReviewAudits({
      range: (total) => {
        pagination = pageOf(total, params);
        return { skip: pagination.start ? pagination.start - 1 : 0, take: pagination.size };
      },
    });
    return { pagination: { ...pagination, rows: read.rows }, found: read.total };
  }
  const wanted = q.toLowerCase();
  const audits = await listReviewAudits(Infinity, undefined, { realNames });
  const matching = audits.filter((audit) => [audit.reviewer, audit.project_name, audit.player_name, `#${audit.project_id}`].some((text) => text?.toLowerCase().includes(wanted)));
  return { pagination: paginate(matching, params), found: matching.length };
}

export default async function ReviewerLogPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");

  const params = await searchParams;
  const q = (queryValue(params.q) ?? "").trim();
  const { pagination, found } = await logPage(q, params, canSeeBuilderPII(access));
  const ids = await reviewerPlayerIds(pagination.rows.map((audit) => audit.reviewer));

  return (
    <div className="flex flex-col gap-4">
      <ReviewLogViews active="checks" />
      <p className="hc-caption max-w-2xl text-sm">
        Each verdict, whether the reviewer opened the repo and demo, the time spent and any change to the hours.
      </p>
      <FilterBar q={q} placeholder="Search by reviewer, project or builder" />
      <Card padding="flush">
        <CardHeader title="Verdicts" icon="history" count={found} />
        <div className="stk">
          <Table headers={["Verdict", "Reviewer", "Project", "Checks", "When"]}>
            {pagination.rows.map((row) => <LogRow key={row.id} row={row} ids={ids} />)}
            {found === 0 && <EmptyRow colSpan={5} title={q ? "No verdict matches" : "No verdicts yet"} icon="history" />}
          </Table>
        </div>
      </Card>
      <QueuePagination pagination={pagination} path="/review/log" filters={{ q }} />
    </div>
  );
}
