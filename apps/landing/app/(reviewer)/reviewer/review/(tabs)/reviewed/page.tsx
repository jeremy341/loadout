import { QueuePagination } from "../QueuePagination";
import { findQueueRows, paginate, queryValue, type Query } from "../queue-view";
import { queueAllows } from "@/reviewer-dash/lib/reviewAccess";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listReviewedProjects } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { Card, CardHeader, FilterBar } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Reviewed" };
export const dynamic = "force-dynamic";

export default async function ReviewedPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  const scoped = (await listReviewedProjects()).filter((row) => queueAllows(access.reviewQueues, row.kind));
  const params = await searchParams;
  const q = queryValue(params.q) ?? "";
  const pagination = paginate(findQueueRows(scoped, q, false), params);
  const { rows, total } = pagination;
  const handles = await slackHandles(rows.map((p) => p.users?.slack_id));

  return (
    <div>
      <FilterBar q={q} placeholder="Search by ship name or number" />
      <Card padding="flush">
        <CardHeader title="Reviewed" icon="history" count={total} />
        <ReviewTable reviewed makerLinks={access.isOwner} rows={rows} handles={handles} emptyLabel={q ? "No reviewed ship matches." : "No projects reviewed yet."} />
      </Card>
      <QueuePagination pagination={pagination} path="/review/reviewed" filters={{ q }} />
    </div>
  );
}
