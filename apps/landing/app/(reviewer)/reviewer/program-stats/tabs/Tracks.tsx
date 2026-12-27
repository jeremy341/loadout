import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadTrackStats, MIN_GROUP, type TrackFigures } from "@/lib/platform/program-track-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, MetricColumns, TrendChart, type Metric, type Tip } from "../charts";
import { chartMarkers } from "../charts/markers";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus } from "../charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./Blank";

const METRICS: { key: keyof TrackFigures; label: string; unit: string; adds: boolean }[] = [
  { key: "ships", label: "Ships", unit: "", adds: true },
  { key: "approved", label: "Approvals", unit: "", adds: true },
  { key: "approvalRate", label: "Approval rate", unit: "%", adds: false },
  { key: "approvedHours", label: "Hours", unit: "h", adds: true },
  { key: "builders", label: "Active builders", unit: "", adds: false },
  { key: "medianHours", label: "Review time", unit: "h", adds: false },
  { key: "created", label: "Projects", unit: "", adds: true },
];

export default async function Tracks({ range }: { range: StatRange }) {
  const { days } = range;
  const [stats, marks] = await Promise.all([loadTrackStats(days, range.end), loadChartMarks(range.from, range.to, range.clock)]);
  const markers = chartMarkers(stats.trend.buckets, marks);
  const before = beforeWords(days);
  const metrics: Metric[] = METRICS.map(({ key, label, unit, adds }) => {
    const total = stats.tracks.reduce((sum, row) => sum + (row.values?.[key] ?? 0), 0);
    return {
      key,
      label,
      unit,
      columns: stats.tracks.map((row) => {
        const value = row.values?.[key] ?? null;
        const by = row.changes?.[key] ?? null;
        const tip: Tip =
          row.values === null
            ? { title: row.track, value: `Fewer than ${MIN_GROUP} builders`, note: "Figures are not shown." }
            : {
                title: row.track,
                value: value === null ? `${label}: none yet` : `${label}: ${value}${unit}`,
                share: adds && value !== null ? shareOf(value, total, "shown tracks") : undefined,
                change: versus(by, before, unit === "%" ? " pts" : unit),
                rows: METRICS.filter((m) => m.key !== key && row.values![m.key] !== null).map((m) => ({ label: m.label, value: `${row.values![m.key]}${m.unit}` })),
              };
        return { name: row.track, color: trackColor(row.track), current: row.values === null ? null : (value ?? 0), previous: value === null || by === null ? null : Math.round((value - by) * 10) / 10, tip };
      }),
    };
  });

  const { buckets, series } = stats.trend;
  const span = (i: number) => (buckets[i]!.from === buckets[i]!.to ? dayLabel(buckets[i]!.from) : `${dayLabel(buckets[i]!.from)} to ${dayLabel(buckets[i]!.to)}`);
  const trendShips = series.reduce((sum, s) => sum + s.values.reduce((a, b) => a + b, 0), 0);
  const trendTips: Tip[] = buckets.map((_, i) => {
    const total = series.reduce((sum, s) => sum + s.values[i]!, 0);
    return {
      title: span(i),
      value: plural(total, "ship"),
      share: shareOf(total, trendShips, "these tracks' ships"),
      change: series.length && series.every((s) => s.previous) ? versus(total - series.reduce((sum, s) => sum + s.previous![i]!, 0), before) : undefined,
      rows: series.map((s) => ({ label: s.track, value: s.previous ? `${s.values[i]} (${s.previous[i]} before)` : String(s.values[i]), color: trackColor(s.track) })),
    };
  });
  const lines = series.map((s) => ({ name: s.track, color: trackColor(s.track), values: s.values }));
  const shipTotal = stats.tracks.reduce((sum, row) => sum + (row.values?.ships ?? 0), 0);
  const hidden = stats.tracks.some((row) => row.values === null);
  // What a measure or a bar needs to be drawn at all.
  const drawn = metrics.filter((m) => m.columns.some((c) => c.current || c.previous));
  const rated = stats.tracks.filter((row) => row.values?.approvalRate != null);
  const worked = stats.tracks.filter((row) => row.values?.approvedHours);
  const quiet = stats.tracks.every((row) => !row.values || (["created", "ships", "approved", "approvedHours", "builders"] as const).every((key) => !row.values![key]));

  if (quiet) return <NoData range={range} tab="tracks" line="Figures per track appear once builders create and ship projects." withheld={hidden} />;

  const top: Section[] = [
    {
      name: "By track",
      empty: drawn.length === 0,
      card: (
        <Card>
          <CardHeader title="By track" action={<span className="hc-caption">Faint: {days === 1 ? "the day" : `${days} days`} before</span>} />
          <MetricColumns metrics={drawn} />
        </Card>
      ),
    },
    {
      name: "Ships over time",
      empty: shipTotal === 0,
      withheld: hidden,
      card: (
        <Card>
          <CardHeader title="Ships over time" />
          <TrendChart key={`${range.from}:${range.to}`} caption="Ships over time by track" markers={markers} labels={buckets.map((b) => dayLabel(b.from))} tips={trendTips} series={lines} height={196} />
        </Card>
      ),
    },
  ];
  const bottom: Section[] = [
    {
      name: "Share of ships",
      empty: shipTotal === 0,
      withheld: hidden,
      card: (
        <Card>
          <CardHeader title="Share of ships" />
          <DonutChart
            key={`${range.from}:${range.to}`}
            caption="Share of ships by track"
            total={shipTotal}
            unit="ships"
            slices={stats.tracks.flatMap((row) =>
              row.values && row.values.ships > 0
                ? [
                    {
                      name: row.track,
                      value: row.values.ships,
                      color: trackColor(row.track),
                      tip: {
                        title: row.track,
                        value: plural(row.values.ships, "ship"),
                        share: shareOf(row.values.ships, shipTotal, "shown ships"),
                        change: versus(row.changes?.ships ?? null, before),
                        rows: [
                          { label: "Approved", value: String(row.values.approved) },
                          { label: "Active builders", value: String(row.values.builders) },
                        ],
                      },
                    },
                  ]
                : [],
            )}
          />
          {hidden && <p className="hc-caption ps-note">Tracks under {MIN_GROUP} builders are not shown.</p>}
        </Card>
      ),
    },
    {
      name: "Approval rate",
      empty: rated.length === 0,
      card: (
        <Card>
          <CardHeader title="Approval rate" />
          <BarList
            key={`${range.from}:${range.to}`}
            caption="Approval rate by track"
            bars={rated.map((row) => {
              const rate = row.values!.approvalRate!;
              return {
                name: row.track,
                value: 100,
                fill: rate,
                color: trackColor(row.track),
                label: `${rate}%`,
                tip: {
                  title: row.track,
                  value: `${rate}% approved`,
                  change: versus(row.changes?.approvalRate ?? null, before, " pts"),
                  rows: [
                    { label: "Approved", value: String(row.values!.approved) },
                    { label: "Ships", value: String(row.values!.ships) },
                  ],
                },
              };
            })}
          />
        </Card>
      ),
    },
    {
      name: "Approved hours",
      empty: worked.length === 0,
      card: (
        <Card>
          <CardHeader title="Approved hours" />
          <BarList
            key={`${range.from}:${range.to}`}
            caption="Approved hours by track"
            bars={worked.map((row) => {
              const value = row.values!.approvedHours;
              return {
                name: row.track,
                value,
                color: trackColor(row.track),
                label: `${value}h`,
                tip: {
                  title: row.track,
                  value: `${value}h approved`,
                  change: versus(row.changes?.approvedHours ?? null, before, "h"),
                  rows: [
                    { label: "Approved ships", value: String(row.values!.approved) },
                    { label: "Active builders", value: String(row.values!.builders) },
                  ],
                },
              };
            })}
          />
        </Card>
      ),
    },
  ];

  return (
    <>
      <Grid className="ps-two" sections={top} />
      <Grid className="ps-three" sections={bottom} />
      <MarkerNote shown={markers.length > 0 && shipTotal > 0} />
      <Missing sections={[...top, ...bottom]} />
    </>
  );
}
