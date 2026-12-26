import { requirePage } from "@/reviewer-dash/lib/guard";
import { BudgetView } from "./BudgetView";
import { databaseConfigured } from "@/lib/platform/db";
import { liveBudgetData } from "@/lib/platform/budget-data";
import { getBudgetCash } from "@/lib/platform/hcb-cash";
import { sampleBudgetData } from "@/lib/reviewer/budget";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";

// Read on every request, so the figures are always today's.
export const dynamic = "force-dynamic";
export const metadata = { title: "Budget" };

export default async function BudgetPage() {
  await requirePage("owner");
  // With a database the page reads the live ledger and orders. A preview with no database shows the sample; production never does.
  if (databaseConfigured()) {
    const [data, cash] = await Promise.all([liveBudgetData(), getBudgetCash()]);
    return <BudgetView data={data} cash={cash} />;
  }
  if (reviewerSamplesOn()) return <BudgetView data={sampleBudgetData()} cash={{ state: "not-connected" }} />;
  return <NotAvailableYet>Budget reads the Ore ledger and orders from the database, and no database is connected.</NotAvailableYet>;
}
