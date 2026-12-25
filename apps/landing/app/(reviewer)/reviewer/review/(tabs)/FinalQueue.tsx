import { integrityRows } from "@/reviewer-dash/lib/integrity";
import type { listProposedBanProjects } from "@/reviewer-dash/lib/db";
import type { requirePage } from "@/reviewer-dash/lib/guard";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { Card, CardHeader, Muted } from "@/reviewer-dash/app/_ui/ui";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { erasureDays } from "@/reviewer-dash/app/_components/ErasureNotice";
import { QueueFilters } from "./QueueFilters";
import { QueuePagination } from "./QueuePagination";
import { findQueueRows, paginate, queryValue, type Query } from "./queue-view";

/** The list behind the Spot check and Proposed bans tabs: ships waiting for a final decision, oldest wait first. */
export async function FinalQueue({ access, params, path, title, icon, source, emptyLabel }: {
  access: Awaited<ReturnType<typeof requirePage>>;
  params: Query;
  path: string;
  title: string;
  icon: "checkmark" | "flag";
  source: Awaited<ReturnType<typeof listProposedBanProjects>>;
  emptyLabel: string;
}) {
  const search = queryValue(params.q)?.trim() ?? "";
  const sort = params.sort === "newest" ? "newest" : "oldest";
  const flagged = access.canFraudReview && params.integrity === "flagged";
  const flaggedIds = new Set(access.canFraudReview ? (await integrityRows(access.session.personId, access.reviewQueues)).rows.map((flag) => flag.projectId) : []);
  const matching = findQueueRows(source, search, sort === "newest")
    .filter((row) => !flagged || flaggedIds.has(Number(row.id)));
  const pagination = paginate(matching, params);
  const { rows, size, total } = pagination;
  const handles = await slackHandles(rows.flatMap((p) => [p.users?.slack_id, p.claimedBy]));
  const filters = { q: search, sort, integrity: flagged ? "flagged" : "" };

  return (
    <div className="flex flex-col gap-4">
      <Card padding="flush">
        <CardHeader title={title} icon={icon} count={source.length} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-4 py-3">
          <QueueFilters path={path} search={search} sort={sort} flags={flagged} canSeeFlags={access.canFraudReview}>
            <input type="hidden" name="size" value={size} />
          </QueueFilters>
          <Muted className="ml-auto text-sm">{total.toLocaleString()} of {source.length.toLocaleString()} ships</Muted>
        </div>
        <ReviewTable makerLinks={access.isOwner} rows={rows} handles={handles} erasure={await erasureDays(rows, access.session.personId)}
          flaggedIds={rows.map((row) => Number(row.id)).filter((id) => flaggedIds.has(id))}
          emptyLabel={search || flagged ? "No ships match these filters." : emptyLabel} />
      </Card>
      <QueuePagination pagination={pagination} path={path} filters={filters} />
    </div>
  );
}
