import { requirePage } from "@/reviewer-dash/lib/guard";
import { BudgetView } from "./BudgetView";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";

export const dynamic = "force-dynamic";
export const metadata = { title: "Budget" };

export default async function BudgetPage() {
  await requirePage("owner");
  if (!reviewerSamplesOn()) {
    return <NotAvailableYet>Budget, Ore balances, and order totals do not have a live ledger reader yet.</NotAvailableYet>;
  }
  return (
    <div className="flex flex-col gap-6">
      <DataNote kind="sample">Budget figures, balances, and order totals below are preview data.</DataNote>
      <BudgetView />
    </div>
  );
}
