import "@/reviewer-dash/app/_ui/stacked-table.css";
import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { ERASURE_SAMPLE_HANDLE, erasurePlan } from "@/lib/reviewer/desk/records-erasure";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { Badge, Button, Card, CardHeader, Field, Input, Mono, Table } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Erasure" };
export const dynamic = "force-dynamic";

export default async function ReviewErasurePage() {
  await requirePage("owner");
  if (!reviewerSamplesOn()) {
    return (
      <div className="flex flex-col gap-6">
        <ReviewSettingsHeader active="erasure" description="Remove one person's data. Shown on a sample handle." />
        <NotAvailableYet>An account erasure executor and live erasure plan are not available yet.</NotAvailableYet>
      </div>
    );
  }

  const plan = erasurePlan(ERASURE_SAMPLE_HANDLE);
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="erasure" description="Remove one person's data. Shown on a sample handle." />
      <DataNote kind="sample">This erasure plan is a preview. No account data is removed.</DataNote>
      <Card padding="flush">
        <CardHeader title={`What removing @${ERASURE_SAMPLE_HANDLE} takes away`} icon="private" count={plan.length} />
        <div className="stk">
        <Table headers={["Area", "What", "Result"]}>
          {plan.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="whitespace-nowrap font-bold">{item.area}</td>
              <td className="max-w-lg whitespace-normal" data-wide>{item.detail}</td>
              <td><Badge tone={item.action === "removed" ? "danger" : "neutral"}>{item.action}</Badge></td>
            </tr>
          ))}
        </Table>
        </div>
      </Card>
      <Card>
        <CardHeader title="Confirm" icon="important" />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Type the handle to confirm" hint={`Type ${ERASURE_SAMPLE_HANDLE} to enable the button.`}>
            <Input disabled placeholder={ERASURE_SAMPLE_HANDLE} aria-label="Handle to confirm" />
          </Field>
          <Button type="button" variant="danger" disabled>Erase <Mono>@{ERASURE_SAMPLE_HANDLE}</Mono></Button>
        </div>
      </Card>
    </div>
  );
}
