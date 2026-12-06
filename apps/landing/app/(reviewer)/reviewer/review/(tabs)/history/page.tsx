import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { listReviewAudits } from "@/reviewer-dash/lib/db";
import { Card } from "@/reviewer-dash/app/_ui/ui";
import { QueuePagination } from "../QueuePagination";
import { paginate, type Query } from "../queue-view";
import { reviewerPlayerIds } from "../reviewerLinks";
import { HistoryToolbar } from "./HistoryFilters";
import { HistoryReviewerSummary, HistoryTable } from "./HistoryTable";
import { HISTORY_PATH, selectHistory } from "./history-view";

export const metadata = { title: "Review history" };
export const dynamic = "force-dynamic";

export default async function ReviewHistoryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");

  const params = await searchParams;
  const audits = await listReviewAudits(Infinity, undefined, { realNames: canSeeBuilderPII(access) });
  const selection = selectHistory(audits, params);
  const pagination = paginate(selection.rows, params);
  const ids = await reviewerPlayerIds(pagination.rows.map((audit) => audit.reviewer));

  return (
    <div>
      <Card padding="flush">
        <HistoryToolbar selection={selection} size={pagination.size} />
        <HistoryReviewerSummary selected={selection.selected} />
        <HistoryTable rows={pagination.rows} ids={ids} view={selection.filters.view} />
      </Card>
      <QueuePagination pagination={pagination} path={HISTORY_PATH} filters={selection.filters} />
    </div>
  );
}
