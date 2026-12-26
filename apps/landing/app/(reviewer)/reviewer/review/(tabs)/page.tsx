import "@/reviewer-dash/app/_ui/stacked-table.css";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import Link from "next/link";
import { QueueFilters } from "./QueueFilters";
import { FilterMenu, FilterOptions } from "../../fulfillment/FilterPanel";
import { QueuePagination } from "./QueuePagination";
import { findQueueRows, paginate, queryValue, reviewHref, type Query } from "./queue-view";
import { integrityRows } from "@/reviewer-dash/lib/integrity";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { countPendingByKind, listShippedProjects, listReviewAudits, openableProjectIds } from "@/reviewer-dash/lib/db";
import { isReviewVerdict } from "@/reviewer-dash/lib/reviewStats";
import { slackHandles, warmSlackHandles } from "@/reviewer-dash/lib/slack";
import { realCollaborators, isRealId } from "@/reviewer-dash/lib/real";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { erasureDays } from "@/reviewer-dash/app/_components/ErasureNotice";
import {
  assigneeOf,
  assignmentDeadlineMs,
  openableQueueIds,
  type QueueLock,
} from "@/reviewer-dash/lib/reviewAssignment";
import { LiveReview } from "@/reviewer-dash/app/_components/LiveReview";
import { reviewErrorCopy } from "@/reviewer-dash/lib/reviewError";
import {
  REVIEW_TYPE_FILTERS,
  filterReviewType,
  parseReviewTypeFilter,
} from "@/reviewer-dash/lib/reviewTypeFilter";
import {
  Badge,
  Callout,
  Card,
  CountBadge,
  Muted,
  Table,
  TextLink,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Needs review" };
export const dynamic = "force-dynamic";

const PER = 15;
// Cold lookup cap
const HANDLE_WAIT_MS = 600;

export default async function ReviewListPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const access = await requirePage("reviewer");
  // Await the gate before any queue data is read or rendered: a fire-and-forget promise could redirect after the page streamed.
  await requireGuidelinesAck(access);
  const viewer = access.session.slackId;
  const params = await searchParams;
  const errorCopy = reviewErrorCopy(queryValue(params.error));
  const typeFilter = parseReviewTypeFilter(queryValue(params.type));
  const requestedKind = params.kind === "hardware" ? "hardware" : "software";
  const kind = access.reviewQueues === "both" ? requestedKind : access.reviewQueues;
  const search = queryValue(params.q)?.trim() ?? "";
  const sort = params.sort === "newest" ? "newest" : "oldest";
  const flagged = access.canFraudReview && params.integrity === "flagged";
  const flaggedIds = new Set(access.canFraudReview ? (await integrityRows(access.session.personId, access.reviewQueues)).rows.map((flag) => flag.projectId) : []);

  // First-pass work only. Final decisions are on the Spot check and Proposed bans tabs.
  // The per-queue split is for a reviewer who can open both queues; a one-queue reviewer is never shown the other queue's number.
  const [myHistory, rowsAll, byKind] = await Promise.all([
    listReviewAudits(Infinity, viewer, { realNames: canSeeBuilderPII(access) }),
    listShippedProjects(viewer, kind, { includeClaimed: true }),
    access.reviewQueues === "both" ? countPendingByKind() : Promise.resolve(null),
  ]);
  // Only reviews: an unship or an hour correction is in the history but is not something the viewer reviewed.
  const myRecent = myHistory.filter((row) => isReviewVerdict(row.verdict)).slice(0, 5);
  const openable = await openableProjectIds(access, myRecent.map((row) => row.project_id));
  const nowMs = Date.now();
  // Everyone can open every row except one reserved for another reviewer.
  // See lib/reviewAssignment.ts.
  const openIds = openableQueueIds(rowsAll, viewer, access.canOpenFullQueue, nowMs);
  const types = REVIEW_TYPE_FILTERS.map((filter) => ({
    ...filter, count: filterReviewType(rowsAll, filter.id).length,
  })).filter((filter) => filter.count > 0 || filter.id === "all" || filter.id === "games" || filter.id === typeFilter);
  const matching = findQueueRows(filterReviewType(rowsAll, typeFilter), search, sort === "newest")
    .filter((row) => !flagged || flaggedIds.has(Number(row.id)));
  const pagination = paginate(matching, params, PER);
  const { rows: slice, page, size, total } = pagination;
  const filters = { kind, type: typeFilter, q: search, sort, integrity: flagged ? "flagged" : "" };

  // One handle lookup for every visible row: makers plus the reviewers
  // holding a claim, so the "is reviewing" tag can name them.
  const handleIds = (list: typeof slice) =>
    list.flatMap((p) => [p.users?.slack_id, p.claimedBy, assigneeOf(p) || null]);
  const [handles, collaborators, erasure] = await Promise.all([
    slackHandles(handleIds(slice), { maxWaitMs: HANDLE_WAIT_MS }),
    realCollaborators(slice.map((p) => Number(p.id)).filter(isRealId)),
    erasureDays(slice, access.session.personId),
  ]);
  warmSlackHandles(handleIds(matching.slice(page * size, (page + 1) * size)));
  const teamSizes: Record<number, number> = {};
  for (const row of collaborators) {
    if (row.status === "accepted") teamSizes[row.project_id] = (teamSizes[row.project_id] ?? 1) + 1;
  }
  // Rows this viewer can't open: reserved for another reviewer. Owners get none.
  const locks: Record<number, QueueLock> = {};
  for (const p of slice) {
    if (openIds.has(Number(p.id))) continue;
    const assignee = assigneeOf(p);
    const deadline = assignmentDeadlineMs(p);
    locks[Number(p.id)] = {
      reason: "assigned",
      assignee: assignee ? (handles.get(assignee) ?? null) : null,
      until: deadline === null ? null : new Date(deadline).toISOString(),
    };
  }


  return (
    <div className="flex flex-col gap-6">
      {errorCopy && (
        <Callout tone="warning" icon="private">
          {errorCopy}
        </Callout>
      )}
      <div>
        <Card padding="flush">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-4 py-3">
            {byKind ? (
              <nav className="hc-segmented" aria-label="Review queue">
                <SlidingPill id="review-queue" />
                {(["software", "hardware"] as const).map((queue) => (
                  <Link key={queue} href={reviewHref("/review", { kind: queue === "hardware" ? queue : "", size: String(size) })}
                    aria-current={kind === queue ? "page" : undefined} aria-label={queue === "hardware" ? "Hardware queue" : "Software queue"}
                    className="hc-segmented-item inline-flex items-center gap-1 px-3">
                    {queue === "hardware" ? "Hardware" : "Software"}
                    <CountBadge>{byKind[queue]}</CountBadge>
                  </Link>
                ))}
              </nav>
            ) : <strong>{kind === "hardware" ? "Hardware queue" : "Software queue"}</strong>}
            <QueueFilters path="/review" search={search} sort={sort} flags={flagged} canSeeFlags={access.canFraudReview} menus={
              <FilterMenu key={`${kind}|${typeFilter}`} label="Project type" summary={types.find((filter) => filter.id === typeFilter)?.label ?? "All types"}>
                <FilterOptions name="type" options={types.map((filter) => ({ key: filter.id, label: `${filter.label} (${filter.count})` }))} selected={[typeFilter]} />
              </FilterMenu>
            }>
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="size" value={size} />
            </QueueFilters>
            <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
              <Muted className="text-sm">{total.toLocaleString()} of {rowsAll.length.toLocaleString()} ships</Muted>
              <LiveReview />
            </div>
          </div>
          <ReviewTable makerLinks={access.isOwner}
            rows={slice}
            teamSizes={teamSizes}
            handles={handles}
            locks={locks}
            erasure={erasure}
            flaggedIds={slice.map((row) => Number(row.id)).filter((id) => flaggedIds.has(id))}
            emptyLabel={search || flagged || typeFilter !== "all"
              ? "No ships match these filters."
              : "Queue's clear. Nothing waiting for review."}
          />
        </Card>
        <QueuePagination pagination={pagination} path="/review" filters={filters} />
      </div>

      {myRecent.length > 0 && (
        <details>
          <summary className="hc-caption mb-3 cursor-pointer text-sm font-bold">Recently reviewed by you</summary>
          <Card padding="flush">
            <div className="stk">
              <Table headers={["Project", "Verdict", "Builder", "When"]}>
                {myRecent.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {openable.has(a.project_id) ? (
                        <TextLink href={`/projects/${a.project_id}`} className="font-bold">
                          {a.project_name}
                        </TextLink>
                      ) : (
                        <span className="font-bold">{a.project_name}</span>
                      )}
                    </td>
                    <td>
                      <Badge>{a.verdict.replaceAll("_", " ")}</Badge>
                    </td>
                    <td data-label="By">{a.player_name}</td>
                    <td className="whitespace-nowrap">
                      <Muted>{formatDateTime(a.created_at)}</Muted>
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          </Card>
        </details>
      )}
    </div>
  );
}
