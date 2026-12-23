import {
  type BudgetData,
  formatOre,
  formatUsd,
  ordersByMonth,
  oreByTrack,
  PLATFORM_BUDGET_CENTS,
  platformCentsPerDay,
  reserves,
  RUN_DAYS,
  UNDECIDED,
} from "@/lib/reviewer/budget";
import { config } from "@/reviewer-dash/app/_generated/config";
import { REVIEWER_PAY_TEXT } from "@/lib/platform/review-rules";
import type { GlyphName } from "@hackclub/icons";
import { Callout, Card, CardHeader, EmptyRow, Icon, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import type { ReactNode } from "react";
import { BudgetCharts } from "./BudgetCharts";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "./budget.css";

// The shared Stat puts a dt inside a div inside a dl, which a screen reader reads as a broken list (axe: definition-list, dlitem). Each tile
// here is its own definition list, so the structure is valid; the look is the shared hc-card and hc-stat classes.
function StatTile({ icon, label, value, hint }: { icon: GlyphName; label: string; value: string; hint: string }) {
  return (
    <div className="hc-card" data-density="compact">
      <dl className="hc-stat m-0 flex flex-col gap-3">
        <dt className="hc-eyebrow flex items-center gap-1"><Icon glyph={icon} size={18} />{label}</dt>
        <dd className="hc-stat-value m-0">{value}</dd>
        <dd className="hc-caption m-0 text-xs">{hint}</dd>
      </dl>
    </div>
  );
}

// A table that scrolls sideways on a phone must be reachable by keyboard and named, so it is a labelled, focusable region.
function Table({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return (
    <div className="stk">
      <div className="hc-table-wrap" role="region" aria-label={label} tabIndex={0}>
        <table className="hc-table">
          <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

const hoursText = (hours: number) => hours.toLocaleString("en-GB", { maximumFractionDigits: 1 });

// data: the live database (lib/platform/budget-data.ts) or the sample (sampleBudgetData). Every figure below is worked out from it when
// the page loads.
export function BudgetView({ data, children }: { data: BudgetData; children?: ReactNode }) {
  const owed = reserves(data);
  const months = ordersByMonth(data.orders);
  const tracks = oreByTrack(data.tracks);

  return (
    <div className="bud-page flex min-w-0 flex-col gap-6 [&>*]:min-w-0">
      <PageHeader title="Budget" description="The platform budget for the run, the Ore builders hold, what open orders will cost and the Ore owed to reviewers. Dollar amounts are USD planning figures." />
      {children}

      <div className="hc-stat-grid">
        <StatTile icon="bank" label="Platform budget" value={formatUsd(PLATFORM_BUDGET_CENTS)} hint={`For the whole ${RUN_DAYS}-day run`} />
        <StatTile icon="payment" label="Per day of the run" value={formatUsd(platformCentsPerDay())} hint={`${formatUsd(PLATFORM_BUDGET_CENTS)} over ${RUN_DAYS} days`} />
        <StatTile icon="package" label="Owed in Ore, at most" value={formatUsd(owed.totalMaxCents)} hint={`About ${formatUsd(owed.totalExpectedCents)} expected, ${formatUsd(owed.totalCents)} before discounts`} />
        <StatTile icon="payment" label="Remaining estimate" value="Not set" hint="There is no cash ledger to take it from" />
      </div>

      <Callout tone="info" icon="info">
        <strong>10 Ore = {formatUsd(config.economy.oreValueUsd * 1000)}.</strong> This is the internal rate for budgeting. It is never shown to builders as a cash value.
      </Callout>

      <div className="grid grid-cols-1 gap-4">
        <Card className="min-w-0">
          <CardHeader title="What we still need to cover" icon="bank" />
          <BudgetCharts kind="obligations" rows={owed.lines.map((line) => ({ label: line.label, value: line.maxCents }))} />
          <Table label="Reserves" headers={["Reserve", "Ore", "Before discounts", "Expected", "At most"]}>
            {owed.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.label}</td>
                <td className="tabular-nums" data-label="Ore">{formatOre(line.ore)}</td>
                <td className="tabular-nums" data-label="Before discounts">{formatUsd(line.cents)}</td>
                <td className="tabular-nums" data-label="Expected">{formatUsd(line.expectedCents)}</td>
                <td className="tabular-nums" data-label="At most">{formatUsd(line.maxCents)}</td>
              </tr>
            ))}
            <tr className="font-bold"><td>Total reserved</td><td data-label="Ore">{formatOre(owed.totalOre)}</td><td data-label="Before discounts">{formatUsd(owed.totalCents)}</td><td data-label="Expected">{formatUsd(owed.totalExpectedCents)}</td><td data-label="At most">{formatUsd(owed.totalMaxCents)}</td></tr>
          </Table>
          <ul className="hc-caption mt-3 list-disc pl-5 text-xs">
            {owed.lines.map((line) => <li key={line.id}><strong>{line.label}.</strong> {line.note}</li>)}
          </ul>
          <p className="hc-caption mt-2 text-xs">
            {data.live ? "Read from the database when this page loaded. Reload for the latest figures." : "Sample figures."} Past orders were worth {Math.round((owed.discountRatio - 1) * 100)}% more than the Ore paid for them.
          </p>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Not decided yet" icon="payment" />
          <dl className="flex flex-col gap-4 text-sm">
            {UNDECIDED.map((item) => (
              <div key={item.label}>
                <dt className="font-bold">{item.label}: <span className="hc-muted">{item.value}</span></dt>
                <dd className="hc-caption text-xs">{item.note}</dd>
              </div>
            ))}
          </dl>
          <p className="hc-caption mt-4 text-xs">The platform budget is the cost of running the platform, decided by the owner. It is not compared with the reserves, which are a different cost.</p>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader title="Orders over time" icon="analytics" />
        <BudgetCharts kind="months" rows={[...months].reverse().map((row) => ({ label: row.month, value: row.cents }))} />
        <Table label="Orders by month" headers={["Month", "Orders", "Ore paid", "Item cost before discounts"]}>
          {months.map((row) => (
            <tr key={row.month}><td>{row.month}</td><td data-label="Orders">{row.orders}</td><td className="tabular-nums" data-label="Ore paid">{formatOre(row.ore)}</td><td className="tabular-nums" data-label="Item cost before discounts">{formatUsd(row.cents)}</td></tr>
          ))}
          {months.length === 0 && <EmptyRow colSpan={4} title="No orders yet" />}
        </Table>
        <p className="hc-caption mt-3 text-xs">Ore paid is what builders spent at their own discount. The dollar column prices the same items before discounts, which is what a fulfiller may spend on them. The team&apos;s supplier cost is not recorded yet, so no cash spend is shown.</p>
      </Card>

      <Card className="min-w-0">
        <CardHeader title="Ore earned by track" icon="checkmark" />
        <Table label="Ore earned by track" headers={["Track", "Builders", "Hours", "Ore", "USD equivalent"]}>
          {tracks.map((row) => (
            <tr key={row.track}><td className="font-bold">{row.track}</td><td data-label="Builders">{row.builders}</td><td className="tabular-nums" data-label="Hours">{hoursText(row.hours)}</td><td className="tabular-nums" data-label="Ore">{formatOre(row.ore)}</td><td className="tabular-nums" data-label="USD equivalent">{formatUsd(row.cents)}</td></tr>
          ))}
        </Table>
        <p className="hc-caption mt-3 text-xs">Builders earn 10 Ore for each approved hour. {REVIEWER_PAY_TEXT} Reviewer pay owed is a reserve above.</p>
      </Card>
    </div>
  );
}
