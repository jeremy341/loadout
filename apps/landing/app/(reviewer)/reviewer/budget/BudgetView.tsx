import {
  type BudgetData,
  formatOre,
  formatUsd,
  fundingEstimate,
  oreCents,
  ordersByMonth,
  ordersByWeek,
  oreByTrack,
  PLATFORM_BUDGET_CENTS,
  platformCentsPerDay,
  reserves,
  RUN_DAYS,
  UNIFIED_FUNDING_CENTS_PER_HOUR,
} from "@/lib/reviewer/budget";
import { type Cash, remainingCashCents } from "@/lib/platform/hcb-cash";
import { config } from "@/reviewer-dash/app/_generated/config";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import type { ReactNode } from "react";
import { BarList, TrendChart, type Tip } from "../program-stats/charts";
import { dayLabel, plural, shareOf, trackColor } from "../program-stats/charts/tips";
import "@/reviewer-dash/app/_ui/stacked-table.css";
// The Program stats look (cards, tiles, graphs); budget.css adds what is only here.
import "../program-stats/program-stats.css";
import "./budget.css";

const hoursText = (hours: number) => hours.toLocaleString("en-GB", { maximumFractionDigits: 1 });

// data: the live database (lib/platform/budget-data.ts) or the sample (sampleBudgetData). Every figure below is worked out from it when
// the page loads.
const TOP_REVIEWERS = 5;
const oreUsd = (ore: number) => `${formatOre(ore)} · ${formatUsd(oreCents(ore))}`;

type ReviewerRow = BudgetData["reviewers"][number];

function ReviewerTable({ rows, label }: { rows: ReviewerRow[]; label: string }) {
  return (
    <div className="stk bud-reviewers">
      <div className="hc-table-wrap" role="region" aria-label={label} tabIndex={0}>
        <table className="hc-table">
          <thead><tr>{["Reviewer", "Still owed", "Paid", "Earned"].map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td className="tabular-nums" data-label="Still owed">{oreUsd(row.pendingOre)}</td>
                <td className="tabular-nums" data-label="Paid">{oreUsd(row.paidOre)}</td>
                <td className="tabular-nums" data-label="Earned">{oreUsd(row.paidOre + row.pendingOre)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BudgetView({ data, cash, children }: { data: BudgetData; cash: Cash; children?: ReactNode }) {
  const owed = reserves(data);
  const months = ordersByMonth(data.orders);
  const weeks = ordersByWeek(data.orders, data.readAt);
  const tracks = oreByTrack(data.tracks);
  const funding = fundingEstimate(data);
  const ledger = cash.state === "ok" ? cash.ledger : null;
  const missing = cash.state === "unavailable" ? "Unavailable" : "Not connected";
  const remaining = remainingCashCents(cash, owed.totalMaxCents);
  const ranked = [...data.reviewers].sort((a, b) => b.pendingOre - a.pendingOre || b.paidOre - a.paidOre);
  const peak = Math.max(1, ...owed.lines.map((line) => line.maxCents));
  const orderCents = months.reduce((sum, row) => sum + row.cents, 0);
  const day = (date: Date) => dayLabel(date.toISOString().slice(0, 10));
  const weekTips: Tip[] = weeks.map((row) => ({
    title: `${day(row.from)} to ${day(row.to)}`,
    value: formatUsd(row.cents),
    share: shareOf(row.cents, orderCents, "all order costs"),
    rows: [{ label: "Orders", value: String(row.orders) }, { label: "Ore paid", value: formatOre(row.ore) }],
  }));
  const trackOre = tracks.reduce((sum, row) => sum + row.ore, 0);

  return (
    <div className="ps-page bud-page">
      <PageHeader title="Budget" />
      {children}

      <Card className="min-w-0">
        <div className="bud-hero">
          <div className="min-w-0">
            <h2 className="hc-eyebrow">We may still have to pay</h2>
            <p className="bud-total">{formatUsd(owed.totalMaxCents)}</p>
            <p className="hc-muted bud-sub">at most, for {formatOre(owed.totalOre)} still owed</p>
            <dl className="bud-facts">
              <div><dt>Expected</dt><dd>{formatUsd(owed.totalExpectedCents)}</dd></div>
              <div><dt>Before discounts</dt><dd>{formatUsd(owed.totalCents)}</dd></div>
            </dl>
            <p className="hc-caption bud-rate">
              10 Ore = {formatUsd(config.economy.oreValueUsd * 1000)}, the internal budgeting rate. It is never shown to builders as a cash value. USD planning figures.
              {data.live ? "" : " Sample figures."}
            </p>
          </div>

          <div className="stk min-w-0">
            <div className="hc-table-wrap" role="region" aria-label="Reserves" tabIndex={0}>
              <table className="hc-table">
                <thead><tr>{["Reserve", "Ore", "Before discounts", "Expected", "At most"].map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
                <tbody>
                  {owed.lines.map((line) => (
                    <tr key={line.id}>
                      <td>
                        {line.label}
                        <span className="bud-bar" aria-hidden="true"><span style={{ width: `${(line.maxCents / peak) * 100}%` }} /></span>
                      </td>
                      <td className="tabular-nums" data-label="Ore">{formatOre(line.ore)}</td>
                      <td className="tabular-nums" data-label="Before discounts">{formatUsd(line.cents)}</td>
                      <td className="tabular-nums" data-label="Expected">{formatUsd(line.expectedCents)}</td>
                      <td className="tabular-nums" data-label="At most">{formatUsd(line.maxCents)}</td>
                    </tr>
                  ))}
                  <tr className="bud-sum">
                    <td>Total reserved</td>
                    <td className="tabular-nums" data-label="Ore">{formatOre(owed.totalOre)}</td>
                    <td className="tabular-nums" data-label="Before discounts">{formatUsd(owed.totalCents)}</td>
                    <td className="tabular-nums" data-label="Expected">{formatUsd(owed.totalExpectedCents)}</td>
                    <td className="tabular-nums" data-label="At most">{formatUsd(owed.totalMaxCents)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Card>

      <div className="ps-two">
      <Card className="bud-fund min-w-0">
        <CardHeader title="Expected funding" action={<span className="hc-caption">Estimate, not cash received</span>} />
        {/* Folded on a phone only; a wide screen always shows it (budget.css). */}
        <details className="hc-details bud-fold">
          <summary>Funding detail</summary>
        </details>
        <div className="bud-extra">
        <p className="bud-say">
          {hoursText(funding.hours)} approved {funding.hours === 1 ? "hour" : "hours"} × {formatUsd(UNIFIED_FUNDING_CENTS_PER_HOUR)}, once shipped to Unified.
        </p>
        <BarList
          caption="Expected funding against costs"
          bars={[
            { name: "Expected funding", value: funding.fundingCents, color: "var(--ps-compute)", note: "Not money received." },
            { name: "May still pay", value: funding.owedCents, color: "var(--ps-systems)", note: "At most, from the reserves." },
            { name: "Past order items", value: funding.pastOrderCents, color: "var(--ps-hardware)", note: "Before discounts, not actual spend." },
          ].map((bar) => ({ ...bar, label: formatUsd(bar.value), tip: { title: bar.name, value: formatUsd(bar.value), note: bar.note } }))}
        />
        </div>
        <dl className="bud-result">
          <dt>Estimated left<span>Funding less both costs. Not a balance.</span></dt>
          <dd>{formatUsd(funding.leftCents)}</dd>
        </dl>
      </Card>

      <Card className="min-w-0">
        <CardHeader title="Cash" action={<span className="hc-caption">{ledger ? "From HCB, cached for one minute" : "HCB bank account"}</span>} />
        <dl className="bud-flow">
          {[
            { label: "Cash in the bank", cents: ledger?.balanceCents ?? null },
            { label: "Money in", cents: ledger?.incomingCents ?? null },
            { label: "Money out", cents: ledger?.outgoingCents ?? null },
          ].map((item, index) => (
            <div key={item.label} className={index > 0 ? "bud-extra" : undefined}>
              <dt>{item.label}</dt>
              <dd className={item.cents === null ? "bud-none" : undefined}>{item.cents === null ? missing : formatUsd(item.cents)}</dd>
            </div>
          ))}
          <div className="bud-left">
            <dt>Remaining estimate</dt>
            <dd className={remaining === null ? "bud-none" : undefined}>{remaining !== null ? formatUsd(remaining) : ledger ? "Unavailable" : missing}</dd>
            <dd className="bud-how">{ledger && remaining === null ? "The ledger does not match the balance, or is old" : "Cash less what we may still pay"}</dd>
          </div>
        </dl>
        <details className="hc-details bud-fold">
          <summary>Cash detail</summary>
        </details>
        <div className="bud-extra">
        <h3 className="bud-subhead">Where cash has gone</h3>
        {!ledger ? (
          <p className="hc-muted ps-empty">{missing}.</p>
        ) : ledger.spending.length === 0 ? (
          <p className="hc-muted ps-empty">No money out yet.</p>
        ) : (
          <BarList
            caption="Where cash has gone"
            bars={ledger.spending.map((row) => ({
              name: row.label,
              value: row.cents,
              color: "var(--ps-signups)",
              label: formatUsd(row.cents),
              tip: { title: row.label, value: formatUsd(row.cents), share: shareOf(row.cents, ledger.outgoingCents, "money out") },
            }))}
          />
        )}
        </div>
      </Card>
      </div>

      <StatTiles label="Platform budget">
        <StatTile label="Platform budget" value={formatUsd(PLATFORM_BUDGET_CENTS)} hint={`For the whole ${RUN_DAYS}-day run`} />
        <StatTile label="Per day of the run" value={formatUsd(platformCentsPerDay())} hint={`${formatUsd(PLATFORM_BUDGET_CENTS)} over ${RUN_DAYS} days`} />
      </StatTiles>

      <div className="ps-two">
        <Card>
          <CardHeader title="Order costs by week" action={weeks.length > 0 ? <span className="hc-caption">USD, before discounts</span> : undefined} />
          {weeks.length === 0 ? (
            <p className="hc-muted ps-empty">No orders yet.</p>
          ) : (
            <>
              <TrendChart
                caption="Order costs by week, before discounts"
                labels={weeks.map((row) => day(row.to))}
                tips={weekTips}
                filled
                height={180}
                series={[{ name: "Order costs (USD)", color: "var(--ps-signups)", values: weeks.map((row) => row.cents / 100) }]}
              />
              <dl className="bud-months">
                {[...months].reverse().map((row) => (
                  <div key={row.month}>
                    <dt>{row.month}</dt>
                    <dd>{formatUsd(row.cents)} · {plural(row.orders, "order")}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Card>

        <Card>
          <CardHeader title="Ore earned by track" action={trackOre > 0 ? <span className="hc-caption">{formatOre(trackOre)}</span> : undefined} />
          {tracks.every((row) => row.hours === 0 && row.builders === 0) ? (
            <p className="hc-muted ps-empty">No approved hours yet.</p>
          ) : (
            <BarList
              caption="Ore earned by track"
              bars={tracks.map((row) => ({
                name: row.track,
                value: row.ore,
                color: trackColor(row.track),
                label: `${formatOre(row.ore)} · ${formatUsd(row.cents)}`,
                tip: {
                  title: row.track,
                  value: formatOre(row.ore),
                  share: shareOf(row.ore, trackOre, "Ore earned"),
                  rows: [
                    { label: "Builders", value: String(row.builders) },
                    { label: "Hours", value: hoursText(row.hours) },
                    { label: "USD equivalent", value: formatUsd(row.cents) },
                  ],
                },
              }))}
            />
          )}
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader title="Reviewer earnings" count={data.reviewers.length || undefined} />
        {data.reviewers.length === 0 ? (
          <p className="hc-muted ps-empty">No reviewer pay yet.</p>
        ) : (
          <>
            {/* The most owed first, and only a handful open, so the card stays the same height however many reviewers there are. */}
            <ReviewerTable rows={ranked.slice(0, TOP_REVIEWERS)} label="Reviewer earnings" />
            {ranked.length > TOP_REVIEWERS && (
              <details className="hc-details">
                <summary>{ranked.length - TOP_REVIEWERS} more reviewers</summary>
                <ReviewerTable rows={ranked.slice(TOP_REVIEWERS)} label="More reviewer earnings" />
              </details>
            )}
          </>
        )}
      </Card>

      <div className="bud-more">
        <details className="hc-details">
          <summary>How these are figured</summary>
          <ul className="hc-details-body">
            {owed.lines.map((line) => <li key={line.id}><strong>{line.label}.</strong> {line.note}</li>)}
            <li>Past orders were worth {Math.round((owed.discountRatio - 1) * 100)}% more than the Ore paid for them.</li>
            <li>Ore paid is what builders spent at their own discount. Order costs price the same items before discounts, which is what a fulfiller may spend on them.</li>
            <li>Builders earn 10 Ore for each approved hour. Reviewer pay is set on Review settings, Pay and perks; what is still owed is a reserve above. It is paid in Ore, not cash.</li>
            <li>Expected funding counts each approved hour once, split between teammates, and leaves banned projects out. Nothing is submitted to the Unified DB from this site yet, so none of it is money received.</li>
            <li>The platform budget is the cost of running the platform, decided by the owner. It is not compared with the reserves, which are a different cost, and is not taken off the estimate.</li>
            <li>{data.live ? "Read from the database when this page loaded. Reload for the latest figures." : "Sample figures."}</li>
          </ul>
        </details>
      </div>
    </div>
  );
}
