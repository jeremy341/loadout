import { QueuePagination } from "../QueuePagination";
import { paginate, type Query } from "../queue-view";
import { queueAllows } from "@/reviewer-dash/lib/reviewAccess";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listReviewedProjects } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Reviewed" };
export const dynamic = "force-dynamic";

export default async function ReviewedPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  const scoped = (await listReviewedProjects()).filter((row) => queueAllows(access.reviewQueues, row.kind));
  const pagination = paginate(scoped, await searchParams);
  const { rows, total } = pagination;
  const handles = await slackHandles(rows.map((p) => p.users?.slack_id));

  return (
    <div>
      <Card padding="flush">
        <CardHeader title="Reviewed" icon="history" count={total} />
        <ReviewTable reviewed makerLinks={access.isOwner} rows={rows} handles={handles} emptyLabel="No projects reviewed yet." />
      </Card>
      <QueuePagination pagination={pagination} path="/review/reviewed" />
    </div>
  );
}
