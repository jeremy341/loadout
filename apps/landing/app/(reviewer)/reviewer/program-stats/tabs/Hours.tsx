import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadHourStats, type Count } from "@/lib/platform/program-review-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart, type Bar, type Slice, type Tip } from "../charts";
import { chartMarkers } from "../charts/markers";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus, windowWords } from "../charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./Blank";

const total = (rows: readonly { count: number }[]) => Math.round(rows.reduce((sum, row) => sum + row.count, 0) * 10) / 10;

const bars = (rows: readonly Count[], color: string, say: (count: number) => string, of: string): Bar[] =>
  rows.map((row) => ({
    name: row.label,
    value: row.count,
    color,
    label: String(row.count),
    tip: { title: row.label, value: say(row.count), share: shareOf(row.count, total(rows), of) },
  }));

// Two parts of a whole, in hours.
function slices(parts: readonly { name: string; value: number; color: string }[], of: string): Slice[] {
  const whole = parts.reduce((sum, part) => sum + part.value, 0);
  return parts.map((part) => ({ ...part, tip: { title: part.name, value: `${part.value}h`, share: shareOf(part.value, whole, of) } }));
}

export default async function Hours({ range }: { range: StatRange }) {
  const { days } = range;
  const [stats, marks] = await Promise.all([loadHourStats(days, range.end), loadChartMarks(range.from, range.to, range.clock)]);
  const markers = chartMarkers(stats.buckets, marks);
  const { changes, claim, source } = stats;
  const before = beforeWords(days);
  const spans = stats.buckets.map((b) => (b.from === b.to ? dayLabel(b.from) : `${dayLabel(b.from)} to ${dayLabel(b.to)}`));
  const series = stats.tracks.map((t) => ({ name: t.name, color: trackColor(t.name), values: t.counts }));
  const tips: Tip[] = stats.overTime.map((hours, i) => ({
    title: spans[i]!,
    value: `${hours}h approved`,
    share: shareOf(hours, stats.hours ?? 0, windowWords(days)),
    rows: series.map((s) => ({ label: s.name, value: `${s.values[i]}h`, color: s.color })),
  }));
  const hint = (by: number | null, unit: string) => <span className="ps-change">{versus(by, before, unit)}</span>;

  if ((stats.ships === 0 || stats.hidden) && stats.declaredAi.length === 0) {
    return <NoData range={range} tab="hours" line="Approved hours appear once reviewers approve ships." withheld={stats.hidden} />;
  }

  const figures = [
    { label: "Approved hours", value: stats.hours, unit: "h", by: changes.hours, byUnit: "h" },
    { label: "Median hours per ship", value: stats.medianHours, unit: "h", by: changes.medianHours, byUnit: "h" },
    { label: "Cut from claims", value: stats.cutPercent, unit: "%", by: changes.cutPercent, byUnit: " pts" },
    { label: "AI-assisted, per reviewers", value: stats.aiPercent, unit: "%", by: changes.aiPercent, byUnit: " pts" },
  ].filter((figure) => figure.value !== null);
  // Approvals from too few builders are withheld; no approvals at all is simply nothing yet.
  const small = stats.hidden;
  const top: Section[] = [
    {
      name: "Approved hours",
      empty: series.length === 0,
      withheld: small,
      card: (
        <Card>
          <CardHeader title="Approved hours" />
          <TrendChart key={`${range.from}:${range.to}`} caption="Approved hours over time by track" markers={markers} labels={stats.buckets.map((b) => dayLabel(b.from))} tips={tips} series={series} stacked height={180} />
        </Card>
      ),
    },
    {
      name: "Hours by track",
      empty: series.length === 0,
      withheld: small,
      card: (
        <Card>
          <CardHeader title="By track" />
          <BarList
            caption="Approved hours by track"
            bars={stats.tracks.map((t) => ({
              name: t.name,
              value: t.hours,
              color: trackColor(t.name),
              label: `${t.hours}h`,
              tip: { title: t.name, value: `${t.hours}h`, share: shareOf(t.hours, stats.hours ?? 0, "approved hours") },
            }))}
          />
        </Card>
      ),
    },
  ];
  const middle: Section[] = [
    {
      name: "Hours per ship",
      empty: stats.perShip.length === 0,
      withheld: small,
      card: (
        <Card>
          <CardHeader title="Hours per ship" />
          <BarList caption="Approved ships by hours" bars={bars(stats.perShip, "var(--ps-tools)", (n) => plural(n, "ship"), "approved ships")} />
        </Card>
      ),
    },
    {
      name: "Claimed vs approved",
      empty: !claim || claim.claimed === 0,
      withheld: small,
      card: claim && (
        <Card>
          <CardHeader title="Claimed vs approved" />
          <DonutChart
            caption="Claimed hours, approved and cut"
            total={Math.round(claim.claimed)}
            unit="h claimed"
            slices={slices(
              [
                { name: "Approved", value: Math.round((claim.claimed - claim.cut) * 10) / 10, color: "var(--ps-compute)" },
                { name: "Cut", value: claim.cut, color: "var(--ps-systems)" },
              ],
              "claimed hours",
            )}
          />
        </Card>
      ),
    },
    {
      name: "How hours were cut",
      empty: stats.cutKinds.length === 0,
      withheld: small,
      card: (
        <Card>
          <CardHeader title="How hours were cut" />
          <BarList caption="Hours cut by kind of decision" bars={bars(stats.cutKinds, "var(--ps-systems)", (n) => `${n}h`, "cut hours")} />
        </Card>
      ),
    },
  ];
  const bottom: Section[] = [
    {
      name: "Hackatime vs journal",
      empty: !source,
      withheld: small,
      card: source && (
        <Card>
          <CardHeader title="Hackatime vs journal" action={<span className="hc-caption">Approved entries</span>} />
          <DonutChart
            caption="Approved hours by source"
            total={Math.round(source.hackatime + source.journal)}
            unit="hours"
            slices={slices(
              [
                { name: "Hackatime", value: source.hackatime, color: "var(--ps-tools)" },
                { name: "Journal", value: source.journal, color: "var(--ps-hardware)" },
              ],
              "approved entry hours",
            )}
          />
        </Card>
      ),
    },
    {
      name: "AI share builders declared",
      empty: stats.declaredAi.length === 0,
      card: (
        <Card>
          <CardHeader title="AI share builders declared" action={<span className="hc-caption">Ships</span>} />
          <BarList caption="Ships by declared AI share" bars={bars(stats.declaredAi, "var(--ps-signups)", (n) => plural(n, "ship"), "declared ships")} />
        </Card>
      ),
    },
  ];

  return (
    <>
      {figures.length > 0 && (
        <StatTiles>
          {figures.map((figure) => (
            <StatTile key={figure.label} label={figure.label} value={`${figure.value}${figure.unit}`} hint={hint(figure.by, figure.byUnit)} />
          ))}
        </StatTiles>
      )}

      <Grid className="ps-two" sections={top} />
      <Grid className="ps-three" sections={middle} />
      <Grid className="ps-two" sections={bottom} />
      <MarkerNote shown={markers.length > 0 && series.length > 0} />
      <Missing sections={[...top, ...middle, ...bottom]} />
    </>
  );
}
