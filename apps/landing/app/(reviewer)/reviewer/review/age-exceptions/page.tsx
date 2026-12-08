import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { QueuePagination } from "../(tabs)/QueuePagination";
import { paginate, type Query } from "../(tabs)/queue-view";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { shipById } from "@/lib/platform/review";
import { MIN_JUSTIFICATION } from "@/lib/reviewer/desk/records-age";
import { AGE_EXCEPTIONS } from "@/lib/reviewer/desk/records-fixtures";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { Button, Card, CardHeader, EmptyState, Mono, TextLink, Table } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Age exceptions" };
export const dynamic = "force-dynamic";

export default async function ReviewAgeExceptionsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePage("owner");
  if (!reviewerSamplesOn()) {
    return (
      <div className="flex flex-col gap-6">
        <ReviewSettingsHeader active="age-exceptions" description="Builders kept in the program outside ages 13 to 18, and why. Every exception needs a reason." />
        <NotAvailableYet>Age exceptions do not have a live database reader yet.</NotAvailableYet>
      </div>
    );
  }

  const pagination = paginate(AGE_EXCEPTIONS, await searchParams);
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="age-exceptions" description="Builders kept in the program outside ages 13 to 18, and why. Every exception needs a reason." />
      <DataNote kind="sample">These exception records are preview data. Adding exceptions is not connected.</DataNote>
      <Card padding="flush">
        <CardHeader title="Age exceptions" icon="important" count={AGE_EXCEPTIONS.length} />
        {AGE_EXCEPTIONS.length === 0 ? (
          <EmptyState title="No age exceptions" icon="checkmark" />
        ) : (
          <Table headers={["Builder", "Ship", "Justification"]}>
            {pagination.rows.map((item) => {
              const ship = shipById(item.ship);
              return (
                <tr key={item.id} className="align-top">
                  <td className="whitespace-nowrap font-bold"><Mono>@{item.handle}</Mono></td>
                  <td className="whitespace-nowrap">{ship ? <TextLink href={`/review/${ship.id.replace(/^sh-/, "")}`}>{ship.title}</TextLink> : item.ship}</td>
                  <td className="max-w-xl whitespace-normal">{item.justification}</td>
                </tr>
              );
            })}
          </Table>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled>Add an exception</Button>
          <span className="hc-caption text-xs">A reason of at least {MIN_JUSTIFICATION} characters is required.</span>
        </div>
      </Card>
      <QueuePagination pagination={pagination} path="/review/age-exceptions" />
    </div>
  );
}
