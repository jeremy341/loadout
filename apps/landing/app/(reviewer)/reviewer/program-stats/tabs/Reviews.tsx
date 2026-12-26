import { loadReviewStats, OUTCOMES, type Count, type Outcome } from "@/lib/platform/program-review-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart, type Bar, type Tip } from "../charts";
import { beforeWords, dayLabel, plural, shareOf, versus, windowWords } from "../charts/tips";

const OUTCOME: Record<Outcome, { name: string; color: string }> = {
  approved: { name: "Approved", color: "var(--ps-compute)" },
  needsChanges: { name: "Needs changes", color: "var(--ps-hardware)" },
  banned: { name: "Banned", color: "var(--ps-systems)" },
};
const PEOPLE = ["var(--ps-tools)", "var(--ps-systems)", "var(--ps-compute)", "var(--ps-hardware)", "var(--ps-signups)"];

const hours = (value: number | null) => (value === null ? "-" : `${value}h`);
const total = (rows: readonly { count: number }[]) => rows.reduce((sum, row) => sum + row.count, 0);

const countBars = (rows: readonly Count[], color: string, one: string, of: string): Bar[] =>
  rows.map((row) => ({
    name: row.label,
    value: row.count,
    color,
    tip: { title: row.label, value: plural(row.count, one), share: shareOf(row.count, total(rows), of) },
  }));

function Empty({ children }: { children: string }) {
  return <p className="hc-muted ps-empty">{children}</p>;
}

export default async function Reviews({ range }: { range: StatRange }) {
  const { days } = range;
  const stats = await loadReviewStats(days, range.end, range.clock);
  const { totals, changes, waits, backlog } = stats;
  const before = beforeWords(days);
  const spans = stats.buckets.map((b) => (b.from === b.to ? dayLabel(b.from) : `${dayLabel(b.from)} to ${dayLabel(b.to)}`));
  const labels = stats.buckets.map((b) => dayLabel(b.from));

  const outcomeSeries = OUTCOMES.map((key) => ({ ...OUTCOME[key], values: stats.outcomes.map((row) => row[key]) }));
  const outcomeTips: Tip[] = stats.outcomes.map((row, i) => ({
    title: spans[i]!,
    value: plural(row.decided, "verdict"),
    share: shareOf(row.decided, totals.decided, windowWords(days)),
    rows: OUTCOMES.map((key) => ({ label: OUTCOME[key].name, value: String(row[key]), color: OUTCOME[key].color })),
  }));
  // Only the days or weeks with a decision have a rate to plot.
  const rated = stats.rates.flatMap((row) => (row.rate === null ? [] : [{ ...row, rate: row.rate, label: dayLabel(row.from) }]));
  const rateTips: Tip[] = rated.map((row, k) => ({
    title: row.from === row.to ? row.label : `${row.label} to ${dayLabel(row.to)}`,
    value: `${row.rate}% approved`,
    share: `${row.approved} of ${row.decided}`,
    change: k === 0 ? undefined : versus(row.rate - rated[k - 1]!.rate, rated[k - 1]!.label, " pts"),
  }));

  const backlogBars: Bar[] = backlog.rows.map((row) => ({
    name: row.label,
    value: row.first + row.second,
    fill: row.first,
    color: "var(--ps-tools)",
    tip: {
      title: `Waiting ${row.label}`,
      value: plural(row.first + row.second, "ship"),
      share: shareOf(row.first + row.second, backlog.total, "the backlog"),
      rows: [
        { label: "First pass (solid)", value: String(row.first) },
        { label: "Second pass (faint)", value: String(row.second) },
      ],
    },
  }));

  const reviewerSeries = stats.reviewers.map((r, k) => ({ name: r.name, color: PEOPLE[k] ?? "var(--ps-other)", values: r.counts }));
  const reviewerTips: Tip[] = stats.buckets.map((_, i) => ({
    title: spans[i]!,
    value: plural(
      reviewerSeries.reduce((sum, s) => sum + s.values[i]!, 0),
      "verdict",
    ),
    rows: reviewerSeries.filter((s) => s.values[i]! > 0).map((s) => ({ label: s.name, value: String(s.values[i]), color: s.color })),
  }));

  const waited = [
    { title: "Wait to first verdict", key: "first" as const, color: "var(--ps-signups)" },
    { title: "Wait to final verdict", key: "final" as const, color: "var(--ps-compute)" },
  ];

  return (
    <>
      <StatTiles>
        <StatTile label="Final verdicts" value={totals.decided} hint={<span className="ps-change">{versus(changes.decided, before)}</span>} />
        <StatTile label="Approval rate" value={totals.rate === null ? "-" : `${totals.rate}%`} hint={<span className="ps-change">{versus(changes.rate, before, " pts")}</span>} />
        <StatTile label="Median to first verdict" value={hours(waits.firstHours)} hint={<span className="ps-change">{versus(changes.firstHours, before, "h")}</span>} />
        <StatTile label="Median to final verdict" value={hours(waits.finalHours)} hint={<span className="ps-change">{versus(changes.finalHours, before, "h")}</span>} />
      </StatTiles>

      <div className="ps-two">
        <Card>
          <CardHeader title="Verdicts" />
          {totals.decided === 0 ? <Empty>No final verdicts in this window.</Empty> : <TrendChart key={`${range.from}:${range.to}`} caption="Final verdicts over time by outcome" labels={labels} tips={outcomeTips} series={outcomeSeries} stacked />}
        </Card>
        <Card>
          <CardHeader title="Approval rate" />
          {rated.length === 0 ? (
            <Empty>No verdicts to rate in this window.</Empty>
          ) : (
            <div className="ps-solo">
              <TrendChart key={`${range.from}:${range.to}`} caption="Approval rate over time, percent" labels={rated.map((r) => r.label)} tips={rateTips} series={[{ name: "Approval rate", color: OUTCOME.approved.color, values: rated.map((r) => r.rate) }]} filled />
            </div>
          )}
        </Card>
      </div>

      <div className="ps-four">
        {waited.map((wait) => {
          const rows = waits.rows.map((row) => ({ label: row.label, count: row[wait.key] }));
          return (
            <Card key={wait.key}>
              <CardHeader title={wait.title} />
              {total(rows) === 0 ? <Empty>No answered ships in this window.</Empty> : <BarList caption={wait.title} bars={countBars(rows, wait.color, "ship", "answered ships")} />}
            </Card>
          );
        })}
        <Card>
          <CardHeader title="Backlog by age" action={<span className="hc-caption">{backlog.total} now</span>} />
          {backlog.total === 0 ? <Empty>Nothing is waiting.</Empty> : <BarList caption="Ships waiting now by age" bars={backlogBars} />}
        </Card>
        <Card>
          <CardHeader title="Resubmissions" />
          {stats.ships === 0 ? (
            <Empty>No ships in this window.</Empty>
          ) : (
            <BarList caption="Ships by times resubmitted" bars={countBars(stats.resubmits, "var(--ps-tools)", "ship", "ships").map((bar) => ({ ...bar, name: `${bar.name}×`, tip: { ...bar.tip, title: `Resubmitted ${bar.name}×` } }))} />
          )}
        </Card>
      </div>

      <div className="ps-two">
        <Card>
          <CardHeader title="Reviewer activity" action={<span className="hc-caption">All passes</span>} />
          {reviewerSeries.length === 0 ? <Empty>No verdicts in this window.</Empty> : <TrendChart key={`${range.from}:${range.to}`} caption="Verdicts over time by reviewer" labels={labels} tips={reviewerTips} series={reviewerSeries} stacked />}
        </Card>
        <Card>
          <CardHeader title="Why changes were asked" />
          {stats.reasons.length === 0 ? (
            <Empty>No changes asked in this window.</Empty>
          ) : (
            <DonutChart
              caption="Needs changes verdicts by reason"
              total={total(stats.reasons)}
              unit="asked"
              slices={countBars(stats.reasons, "", "verdict", "changes asked").map((bar, k) => ({ name: bar.name, value: bar.value, color: PEOPLE[k] ?? "var(--ps-other)", tip: bar.tip }))}
            />
          )}
        </Card>
      </div>
    </>
  );
}
