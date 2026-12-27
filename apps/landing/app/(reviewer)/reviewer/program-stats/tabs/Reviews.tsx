import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadReviewStats, OUTCOMES, type Count, type Outcome } from "@/lib/platform/program-review-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart, type Bar, type Tip } from "../charts";
import { chartMarkers } from "../charts/markers";
import { beforeWords, dayLabel, plural, shareOf, versus, windowWords } from "../charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./Blank";

const OUTCOME: Record<Outcome, { name: string; color: string }> = {
  approved: { name: "Approved", color: "var(--ps-compute)" },
  needsChanges: { name: "Needs changes", color: "var(--ps-hardware)" },
  banned: { name: "Banned", color: "var(--ps-systems)" },
};
const PEOPLE = ["var(--ps-tools)", "var(--ps-systems)", "var(--ps-compute)", "var(--ps-hardware)", "var(--ps-signups)"];

const total = (rows: readonly { count: number }[]) => rows.reduce((sum, row) => sum + row.count, 0);

const countBars = (rows: readonly Count[], color: string, one: string, of: string): Bar[] =>
  rows.map((row) => ({
    name: row.label,
    value: row.count,
    color,
    tip: { title: row.label, value: plural(row.count, one), share: shareOf(row.count, total(rows), of) },
  }));

export default async function Reviews({ range }: { range: StatRange }) {
  const { days } = range;
  const [stats, marks] = await Promise.all([loadReviewStats(days, range.end, range.clock), loadChartMarks(range.from, range.to, range.clock)]);
  const markers = chartMarkers(stats.buckets, marks);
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

  const answered = (key: "first" | "final") => waits.rows.map((row) => ({ label: row.label, count: row[key] }));
  const waitCards: Section[] = waited.map((wait) => ({
    name: wait.title,
    empty: total(answered(wait.key)) === 0,
    card: (
      <Card>
        <CardHeader title={wait.title} />
        <BarList caption={wait.title} bars={countBars(answered(wait.key), wait.color, "ship", "answered ships")} />
      </Card>
    ),
  }));
  const backlogCard: Section = {
    name: "Backlog by age",
    empty: backlog.total === 0,
    card: (
      <Card>
        <CardHeader title="Backlog by age" action={<span className="hc-caption">{backlog.total} now</span>} />
        <BarList caption="Ships waiting now by age" bars={backlogBars} />
      </Card>
    ),
  };

  if (totals.decided === 0 && stats.ships === 0 && reviewerSeries.length === 0) {
    return (
      <>
        <NoData range={range} tab="reviews" line="Verdicts and waiting times appear once ships are reviewed." />
        <Grid className="ps-two" title="As it stands now" sections={[backlogCard]} />
      </>
    );
  }

  const top: Section[] = [
    {
      name: "Verdicts",
      empty: totals.decided === 0,
      card: (
        <Card>
          <CardHeader title="Verdicts" />
          <TrendChart key={`${range.from}:${range.to}`} caption="Final verdicts over time by outcome" markers={markers} labels={labels} tips={outcomeTips} series={outcomeSeries} stacked />
        </Card>
      ),
    },
    {
      name: "Approval rate",
      empty: rated.length === 0,
      card: (
        <Card>
          <CardHeader title="Approval rate" />
          <div className="ps-solo">
            <TrendChart
              key={`${range.from}:${range.to}`}
              caption="Approval rate over time, percent"
              labels={rated.map((r) => r.label)}
              markers={chartMarkers(rated, marks)}
              tips={rateTips}
              series={[{ name: "Approval rate", color: OUTCOME.approved.color, values: rated.map((r) => r.rate) }]}
              filled
            />
          </div>
        </Card>
      ),
    },
  ];
  const middle: Section[] = [
    ...waitCards,
    backlogCard,
    {
      name: "Resubmissions",
      empty: stats.ships === 0,
      card: (
        <Card>
          <CardHeader title="Resubmissions" />
          <BarList
            caption="Ships by times resubmitted"
            bars={countBars(stats.resubmits, "var(--ps-tools)", "ship", "ships").map((bar) => ({ ...bar, name: `${bar.name}×`, tip: { ...bar.tip, title: `Resubmitted ${bar.name}×` } }))}
          />
        </Card>
      ),
    },
  ];
  const people: Section[] = [
    {
      name: "Reviewer activity",
      empty: reviewerSeries.length === 0,
      card: (
        <Card>
          <CardHeader title="Reviewer activity" action={<span className="hc-caption">All passes</span>} />
          <TrendChart key={`${range.from}:${range.to}`} caption="Verdicts over time by reviewer" markers={markers} labels={labels} tips={reviewerTips} series={reviewerSeries} stacked />
        </Card>
      ),
    },
    {
      name: "Why changes were asked",
      empty: stats.reasons.length === 0,
      card: (
        <Card>
          <CardHeader title="Why changes were asked" />
          <DonutChart
            caption="Needs changes verdicts by reason"
            total={total(stats.reasons)}
            unit="asked"
            slices={countBars(stats.reasons, "", "verdict", "changes asked").map((bar, k) => ({ name: bar.name, value: bar.value, color: PEOPLE[k] ?? "var(--ps-other)", tip: bar.tip }))}
          />
        </Card>
      ),
    },
  ];

  return (
    <>
      <StatTiles>
        <StatTile label="Final verdicts" value={totals.decided} hint={<span className="ps-change">{versus(changes.decided, before)}</span>} />
        {totals.rate !== null && <StatTile label="Approval rate" value={`${totals.rate}%`} hint={<span className="ps-change">{versus(changes.rate, before, " pts")}</span>} />}
        {waits.firstHours !== null && <StatTile label="Median to first verdict" value={`${waits.firstHours}h`} hint={<span className="ps-change">{versus(changes.firstHours, before, "h")}</span>} />}
        {waits.finalHours !== null && <StatTile label="Median to final verdict" value={`${waits.finalHours}h`} hint={<span className="ps-change">{versus(changes.finalHours, before, "h")}</span>} />}
      </StatTiles>

      <Grid className="ps-two" sections={top} />
      <Grid className="ps-four" sections={middle} />
      <Grid className="ps-two" sections={people} />
      <MarkerNote shown={markers.length > 0 && (totals.decided > 0 || reviewerSeries.length > 0)} />
      <Missing sections={[...top, ...middle, ...people]} />
    </>
  );
}
