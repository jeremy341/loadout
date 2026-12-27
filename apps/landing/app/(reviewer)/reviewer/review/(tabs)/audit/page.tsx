import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { canSeeBuilderPII } from "@/reviewer-dash/lib/reviewAccess";
import { listReviewAudits } from "@/reviewer-dash/lib/db";
import { QueuePagination } from "../QueuePagination";
import { ReviewLogViews } from "../ReviewLogViews";
import { AUDIT_PATH, selectAudits } from "../audit-view";
import { paginate, type Query } from "../queue-view";
import { reviewerPlayerIds } from "../reviewerLinks";
import { AuditFilters } from "./AuditFilters";
import { NoteCards, ReviewerSummaryCard, ReviewerTable } from "./AuditNotes";

export const metadata = { title: "Review log" };
export const dynamic = "force-dynamic";

export default async function AuditNotesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");

  const params = await searchParams;
  const audits = await listReviewAudits(Infinity, undefined, { realNames: canSeeBuilderPII(access) });
  const selection = selectAudits(audits, params);
  const pagination = paginate(selection.rows, params);
  const ids = await reviewerPlayerIds(pagination.rows.map((audit) => audit.reviewer));

  return (
    <div className="flex flex-col gap-4">
      <ReviewLogViews active="notes" />
      <p className="hc-caption max-w-2xl text-sm">
        The internal notes written with each verdict. Builders never see them. Pick a reviewer to see every review they made.
      </p>
      <AuditFilters selection={selection} size={pagination.size} />
      {selection.selected && (
        <>
          <ReviewerSummaryCard selected={selection.selected} />
          <ReviewerTable rows={pagination.rows} />
        </>
      )}
      <NoteCards rows={pagination.rows} ids={ids} />
      <QueuePagination pagination={pagination} path={AUDIT_PATH} filters={selection.filters} />
    </div>
  );
}
