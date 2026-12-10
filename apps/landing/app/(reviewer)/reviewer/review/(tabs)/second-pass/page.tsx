import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listProposedBanProjects, listSecondPassProjects } from "@/reviewer-dash/lib/db";
import { listIntegrityFlags } from "@/reviewer-dash/lib/sample/integrity";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { Card, Muted } from "@/reviewer-dash/app/_ui/ui";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { QueueFilters } from "../QueueFilters";
import { QueuePagination } from "../QueuePagination";
import { findQueueRows, paginate, queryValue, reviewHref, secondPassView, type Query } from "../queue-view";

export const metadata = { title: "Second pass" };
export const dynamic = "force-dynamic";

export default async function SecondPassPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner && !access.canSecondPass) redirect("/review");

  const params = await searchParams;
  const view = secondPassView(params.view, access.isOwner);
  if (!view) redirect("/review");

  const path = "/review/second-pass";
  const kind = access.reviewQueues === "both" ? undefined : access.reviewQueues;
  const search = queryValue(params.q)?.trim() ?? "";
  const sort = params.sort === "newest" ? "newest" : "oldest";
  const sampleIntegrityAvailable = reviewerSamplesOn();
  const flagged = access.canFraudReview && sampleIntegrityAvailable && params.integrity === "flagged";
  const integrityUnavailable = access.canFraudReview && params.integrity === "flagged" && !sampleIntegrityAvailable;
  const flaggedIds = new Set(access.canFraudReview && sampleIntegrityAvailable ? listIntegrityFlags().map((flag) => flag.projectId) : []);
  const source = view === "bans"
    ? await listProposedBanProjects(kind)
    : await listSecondPassProjects(access.session.slackId, kind, { includeClaimed: true });
  const matching = findQueueRows(source, search, sort === "newest")
    .filter((row) => !flagged || flaggedIds.has(Number(row.id)));
  const pagination = paginate(matching, params);
  const { rows, size, total } = pagination;
  const handles = await slackHandles(rows.flatMap((p) => [p.users?.slack_id, p.claimedBy]));
  const filters = { view: view === "bans" ? view : "", q: search, sort, integrity: flagged ? "flagged" : "" };

  return (
    <div className="flex flex-col gap-4">
      {integrityUnavailable && <NotAvailableYet>Live integrity checks are not connected; the second-pass queue below still uses live projects.</NotAvailableYet>}
      {access.canFraudReview && sampleIntegrityAvailable && <DataNote kind="sample">The integrity filter uses sample flags, not live risk checks.</DataNote>}
      <Card padding="flush">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-4 py-3">
          {access.isOwner && (
            <nav className="hc-segmented" aria-label="Second pass views">
              <Link href={reviewHref(path, { ...filters, view: "", size: String(size) })}
                aria-current={view === "reviews" ? "page" : undefined} className="hc-segmented-item">Final reviews</Link>
              <Link href={reviewHref(path, { ...filters, view: "bans", size: String(size) })}
                aria-current={view === "bans" ? "page" : undefined} className="hc-segmented-item">Ban proposals</Link>
            </nav>
          )}
          <QueueFilters path={path} search={search} sort={sort} flags={flagged} canSeeFlags={access.canFraudReview && sampleIntegrityAvailable}>
            {view === "bans" && <input type="hidden" name="view" value={view} />}
            <input type="hidden" name="size" value={size} />
          </QueueFilters>
          <Muted className="ml-auto text-sm">{total.toLocaleString()} of {source.length.toLocaleString()} ships</Muted>
        </div>
        <ReviewTable makerLinks={access.isOwner} rows={rows} handles={handles}
          flaggedIds={rows.map((row) => Number(row.id)).filter((id) => flaggedIds.has(id))}
          emptyLabel={search || flagged ? "No ships match these filters." : view === "bans"
            ? "Nothing waiting on a ban decision right now."
            : "Nothing waiting on a second pass right now."} />
      </Card>
      <QueuePagination pagination={pagination} path={path} filters={filters} />
    </div>
  );
}
