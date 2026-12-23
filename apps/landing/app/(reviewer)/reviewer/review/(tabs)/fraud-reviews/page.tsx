import "@/reviewer-dash/app/_ui/stacked-table.css";
import { QueuePagination } from "../QueuePagination";
import { paginate, type Query } from "../queue-view";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import { integrityRows } from "@/reviewer-dash/lib/integrity";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { Badge, Card, CardHeader, EmptyState, Mono, Muted, StatusBadge, Table, TextLink } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Integrity reviews" };
export const dynamic = "force-dynamic";

const KIND_LABEL = { ai: "AI usage", "double-dip": "Double dip", evidence: "Evidence" } as const;
const STATUS_OF: Record<string, string> = {
  waiting: "shipped",
  submitted: "shipped",
  "in-review": "shipped",
  claimed: "shipped",
  "second-pass": "second_review",
  "proposed-ban": "second_review",
  approved: "approved",
  "needs-changes": "needs_changes",
  banned: "banned",
};

export default async function IntegrityReviewsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage({ review: "fraud" });
  if (access.isReviewer) await requireGuidelinesAck(access);
  const flags = await integrityRows(access.session.personId, access.reviewQueues);
  if (!flags.available) {
    return <NotAvailableYet>There are no reviewer records to check here.</NotAvailableYet>;
  }

  const pagination = paginate(flags.rows, await searchParams);
  const { rows, total, start } = pagination;
  return (
    <div className="flex flex-col gap-6">
      {reviewerSamplesOn() && <DataNote kind="sample">Rows for sample projects are sample flags. They do not issue verdicts.</DataNote>}
      <p className="hc-caption max-w-2xl text-sm">
        Ships in review with something to look at: copied or thin journals, very long days, hours with no tracked time, and possible
        double dipping. Your own ships are left out. A flag never gives a verdict.
        {access.isReviewer && " Open a ship to see its evidence."}
      </p>
      <Card padding="flush">
        <CardHeader title="Integrity reviews" icon="private" count={total} />
        <div className="stk">
        <Table headers={["Project", "Flag", "What was found", "Status"]}>
          {rows.map((row, index) => (
            <tr key={`${row.projectId}-${start + index}`} className="align-top">
              <td>
                {access.isReviewer ? <TextLink href={`/review/${row.projectId}`} className="font-bold">{row.title}</TextLink> : <strong>{row.title}</strong>}
                <div className="hc-caption mt-1 text-xs"><Mono>#{row.projectId}</Mono> by {row.builder}</div>
              </td>
              <td><Badge tone={row.kind === "double-dip" ? "danger" : "warning"}>{KIND_LABEL[row.kind]}</Badge></td>
              <td className="max-w-md whitespace-normal" data-wide><div className="font-bold">{row.headline}</div><Muted className="text-xs">{row.detail}</Muted></td>
              <td><StatusBadge status={STATUS_OF[row.status] ?? row.status} /></td>
            </tr>
          ))}
        </Table>
        </div>
        {rows.length === 0 && <EmptyState title="No integrity flags" icon="private" />}
      </Card>
      <QueuePagination pagination={pagination} path="/review/fraud-reviews" />
    </div>
  );
}
