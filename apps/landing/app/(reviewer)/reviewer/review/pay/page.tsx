import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { QueuePagination } from "../(tabs)/QueuePagination";
import { paginate, type Query } from "../(tabs)/queue-view";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { REVIEWERS, countsTotal } from "@/lib/platform/review";
import { PERK_REVIEWERS } from "@/lib/reviewer/desk/records-fixtures";
import { PAY_PER_REVIEW, PAY_PER_REVIEW_NOTE, PERKS_PROVISIONAL, PERK_MILESTONES, perkProgress } from "@/lib/reviewer/desk/records-perks";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { Badge, Card, CardHeader, Mono, Table } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Pay and perks" };
export const dynamic = "force-dynamic";

// The rates are decided (review-rules.ts reviewPayoutFor), so they show with live data and sample data alike.
function PayPerReview() {
  return (
    <Card>
      <CardHeader title="Pay per review" icon="payment" />
      <div className="flex flex-wrap items-center gap-3">
        <Badge>{PAY_PER_REVIEW}</Badge>
        <span className="hc-caption text-sm">{PAY_PER_REVIEW_NOTE}</span>
      </div>
    </Card>
  );
}

export default async function ReviewPayPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePage("owner");
  if (!reviewerSamplesOn()) {
    return (
      <div className="flex flex-col gap-6">
        <ReviewSettingsHeader active="pay" description="What reviewers are paid and the perks they earn at review milestones." />
        <PayPerReview />
        <NotAvailableYet>Milestone perks and each reviewer's progress are not connected to a live record source yet.</NotAvailableYet>
      </div>
    );
  }

  const people = REVIEWERS.filter((person) => PERK_REVIEWERS.includes(person.id));
  const pagination = paginate(people, await searchParams);
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="pay" description="What reviewers are paid and the perks they earn at review milestones." />
      <DataNote kind="sample">Pay, milestones, and reviewer progress are preview data. The controls remain unavailable.</DataNote>
      <PayPerReview />
      <Card padding="flush">
        <CardHeader title="Milestone perks" icon="rep" />
        <p className="hc-caption px-4 py-3 text-sm">{PERKS_PROVISIONAL} A milestone is a number of reviews. Reviews are every counted verdict.</p>
        <Table headers={["Milestone", "Reviews", "Perk"]}>
          {PERK_MILESTONES.map((item) => (
            <tr key={item.id}>
              <td className="font-bold">{item.label}</td>
              <td className="hc-mono">{item.reviews}</td>
              <td>{item.perk}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card padding="flush">
        <CardHeader title="Progress by reviewer" icon="leaders" count={people.length} />
        <Table headers={["Reviewer", "Reviews", "Next milestone"]}>
          {pagination.rows.map((person) => {
            const progress = perkProgress(countsTotal(person.verdicts.all));
            return (
              <tr key={person.id}>
                <td className="font-bold"><Mono>@{person.handle}</Mono></td>
                <td className="hc-mono">{progress.reviews}</td>
                <td>{progress.next ? `${progress.next.label}, ${progress.next.remaining} to go` : "Every milestone reached"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <QueuePagination pagination={pagination} path="/review/pay" />
    </div>
  );
}
