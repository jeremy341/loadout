import Link from "next/link";
import { QueueFilters } from "./QueueFilters";
import { QueuePagination } from "./QueuePagination";
import { findQueueRows, paginate, queryValue, reviewHref, type Query } from "./queue-view";
import { listIntegrityFlags } from "@/reviewer-dash/lib/sample/integrity";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { countPendingByKind, listShippedProjects, listReviewAudits } from "@/reviewer-dash/lib/db";
import { slackHandles, warmSlackHandles } from "@/reviewer-dash/lib/slack";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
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
  ButtonLink,
  Callout,
  Card,
  CountBadge,
  Muted,
  NativeSelect,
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
  const sampleIntegrityAvailable = reviewerSamplesOn();
  const flagged = access.canFraudReview && sampleIntegrityAvailable && params.integrity === "flagged";
  const integrityUnavailable = access.canFraudReview && params.integrity === "flagged" && !sampleIntegrityAvailable;
  const flaggedIds = new Set(access.canFraudReview && sampleIntegrityAvailable ? listIntegrityFlags().map((flag) => flag.projectId) : []);

  // First-pass work only. Second passs are on the Second pass tab.
  // The per-queue split is for a reviewer who can open both queues; a one-queue reviewer is never shown the other queue's number.
  const [myRecent, rowsAll, byKind] = await Promise.all([
    listReviewAudits(5, viewer, { realNames: canSeeBuilderPII(access) }),
    listShippedProjects(viewer, kind, { includeClaimed: true }),
    access.reviewQueues === "both" ? countPendingByKind() : Promise.resolve(null),
  ]);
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
  const handles = await slackHandles(handleIds(slice), { maxWaitMs: HANDLE_WAIT_MS });
  warmSlackHandles(handleIds(matching.slice(page * size, (page + 1) * size)));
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
      {integrityUnavailable && <NotAvailableYet>Live integrity checks are not connected; the review queue below still uses live projects.</NotAvailableYet>}
      {access.canFraudReview && sampleIntegrityAvailable && <DataNote kind="sample">The integrity filter above uses sample flags, not live risk checks.</DataNote>}
      {errorCopy && (
        <Callout tone="warning" icon="private">
          {errorCopy}
        </Callout>
      )}
      <div className="flex justify-end">
        <ButtonLink href="/custom-orders" variant="outline" size="sm">Custom Orders</ButtonLink>
      </div>
      <div>
        <Card padding="flush">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-4 py-3">
            {byKind ? (
              <nav className="hc-segmented" aria-label="Review queue">
                {(["software", "hardware"] as const).map((queue) => (
                  <Link key={queue} href={reviewHref("/review", { kind: queue === "hardware" ? queue : "", size: String(size) })}
                    aria-current={kind === queue ? "page" : undefined} aria-label={queue === "hardware" ? "Hardware queue" : "Software queue"}
                    className="hc-segmented-item inline-flex items-center gap-1">
                    {queue === "hardware" ? "Hardware" : "Software"}
                    <CountBadge>{byKind[queue]}</CountBadge>
                  </Link>
                ))}
              </nav>
            ) : <strong>{kind === "hardware" ? "Hardware queue" : "Software queue"}</strong>}
            <QueueFilters path="/review" search={search} sort={sort} flags={flagged} canSeeFlags={access.canFraudReview && sampleIntegrityAvailable}>
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="size" value={size} />
              <NativeSelect name="type" defaultValue={typeFilter} key={typeFilter} aria-label="Project type">
                {types.map((filter) => <option key={filter.id} value={filter.id}>{filter.label} ({filter.count})</option>)}
              </NativeSelect>
            </QueueFilters>
            <div className="ml-auto flex items-center gap-3">
              <Muted className="text-sm">{total.toLocaleString()} of {rowsAll.length.toLocaleString()} ships</Muted>
              <LiveReview />
            </div>
          </div>
          <ReviewTable makerLinks={access.isOwner}
            rows={slice}
            handles={handles}
            locks={locks}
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
            <Table headers={["Project", "Verdict", "Builder", "When"]}>
              {myRecent.map((a) => (
                <tr key={a.id}>
                  <td>
                    <TextLink href={`/projects/${a.project_id}`} className="font-bold">
                      {a.project_name}
                    </TextLink>
                  </td>
                  <td>
                    <Badge>{a.verdict.replaceAll("_", " ")}</Badge>
                  </td>
                  <td>{a.player_name}</td>
                  <td className="whitespace-nowrap">
                    <Muted>{formatDateTime(a.created_at)}</Muted>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </details>
      )}
    </div>
  );
}
