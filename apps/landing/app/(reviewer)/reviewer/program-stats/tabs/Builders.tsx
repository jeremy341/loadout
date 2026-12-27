import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadBuilderStats } from "@/lib/platform/program-people-stats";
import { loadStallStats } from "@/lib/platform/program-stall-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { MIN_GROUP } from "@/lib/platform/program-track-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader, TextLink } from "@/reviewer-dash/app/_ui/ui";
import { BarList, TrendChart, type Tip } from "../charts";
import { chartMarkers } from "../charts/markers";
import { beforeWords, dayLabel, plural, shareOf, versus } from "../charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./Blank";
import { Heatmap } from "./Heatmap";
import { stallSections, Stalls } from "./Stalls";

const day = (date: Date) => dayLabel(date.toISOString().slice(0, 10));
const span = ({ from, to }: { from: Date; to: Date }) => {
  const last = new Date(to.getTime() - 86_400_000);
  return last > from ? `${day(from)} to ${day(last)}` : day(from);
};

export default async function Builders({ range }: { range: StatRange }) {
  const { days } = range;
  const [stats, marks, stalls] = await Promise.all([loadBuilderStats(days, range.end), loadChartMarks(range.from, range.to, range.clock), loadStallStats(range.clock)]);
  const markers = chartMarkers(stats.series, marks);
  const stalled = stallSections(stalls);
  const before = beforeWords(days);
  const change = (by: number | null) => versus(by, before);
  const first = stats.funnel[0]!.count;
  const activeSum = stats.series.reduce((n, p) => n + p.active, 0);
  const levels = stats.levels.reduce((n, band) => n + (band.count ?? 0), 0);

  const referred = stats.referrals ? stats.referrals.made + stats.referrals.qualified : 0;
  const retentionCard: Section = {
    name: "Retention",
    empty: stats.retention.every((row) => row.size === null),
    withheld: stats.retention.length > 0,
    card: (
      <Card>
        <CardHeader title="Retention" action={<span className="hc-caption">By week joined</span>} />
        <Heatmap
          key={`${range.from}:${range.to}`}
          caption="Share of each signup week still active, by week since joining"
          rows={stats.retention.map((row) => ({
            label: day(row.from),
            cells: row.cells.map((cell, week) => {
              if (!cell) return null;
              const tip: Tip = { title: `Joined week of ${day(row.from)}`, value: `${cell.share}% active`, share: `${cell.active} of ${row.size}`, note: `Week ${week} after joining` };
              return { share: cell.share, tip };
            }),
          }))}
        />
      </Card>
    ),
  };
  const levelCard: Section = {
    name: "Builders by level",
    empty: stats.levels.every((band) => band.count === 0),
    card: (
      <Card>
        <CardHeader title="Builders by level" action={<span className="hc-caption">Highest track, now</span>} />
        <BarList
          key={`${range.from}:${range.to}`}
          caption="Builders by level"
          bars={stats.levels.map((band) => ({
            name: `LV.${band.low} to ${band.high}`,
            value: band.count ?? 0,
            color: "var(--ps-signups)",
            label: band.count === null ? `<${MIN_GROUP}` : String(band.count),
            tip: {
              title: `LV.${band.low} to ${band.high}`,
              value: band.count === null ? `Fewer than ${MIN_GROUP} builders` : plural(band.count, "builder"),
              share: band.count === null ? undefined : shareOf(band.count, levels, "those shown"),
            },
          }))}
        />
      </Card>
    ),
  };

  if (stats.signups === 0 && stats.active === 0 && referred === 0) {
    return (
      <>
        <NoData range={range} tab="builders" line="Signups and activity appear once builders join and write." />
        <Grid className="ps-two" title="As it stands now" sections={[retentionCard, levelCard].filter((section) => !section.empty)} />
        <Stalls sections={stalled} />
      </>
    );
  }

  const top: Section[] = [
    {
      name: "Funnel",
      empty: first === 0,
      card: (
        <Card>
          <CardHeader title="Funnel" action={<span className="hc-caption">{days === 1 ? "That day's signups" : `Signups in these ${days} days`}, as of now</span>} />
          <BarList
            key={`${range.from}:${range.to}`}
            caption="How far this window's signups have got"
            bars={stats.funnel.map((row) => ({
              name: row.step,
              value: row.count,
              color: "var(--ps-signups)",
              label: `${Math.round((row.count / first) * 100)}%`,
              tip: { title: row.step, value: plural(row.count, "builder"), share: shareOf(row.count, first, "signups") },
            }))}
          />
        </Card>
      ),
    },
    {
      name: "Active builders",
      empty: activeSum === 0,
      card: (
        <Card>
          <CardHeader title="Active builders" />
          <TrendChart
            key={`${range.from}:${range.to}`}
            caption="Active builders over time, new and returning"
            markers={markers}
            labels={stats.series.map((p) => day(p.from))}
            stacked
            height={158}
            series={[
              { name: "Returning", color: "var(--ps-signups)", values: stats.series.map((p) => p.returning) },
              { name: "New", color: "var(--ps-compute)", values: stats.series.map((p) => p.fresh) },
            ]}
            tips={stats.series.map((p) => ({
              title: span(p),
              value: `${p.active} active`,
              rows: [
                { label: "Returning", value: String(p.returning), color: "var(--ps-signups)" },
                { label: "New", value: String(p.fresh), color: "var(--ps-compute)" },
              ],
            }))}
          />
        </Card>
      ),
    },
  ];
  const middle: Section[] = [retentionCard, levelCard];
  // No referral at all yet: the section does not exist.
  const referrals: Section[] = stats.referrals
    ? [
        {
          name: "Referrals",
          empty: referred === 0,
          card: (
            <Card>
              <CardHeader title="Referrals" action={<span className="hc-caption">{change(stats.referrals!.madeChange)}</span>} />
              <TrendChart
                key={`${range.from}:${range.to}`}
                caption="Referrals made and counted over time"
                markers={chartMarkers(stats.referrals!.series, marks)}
                labels={stats.referrals!.series.map((p) => day(p.from))}
                height={120}
                series={[
                  { name: "Referred", color: "var(--ps-signups)", values: stats.referrals!.series.map((p) => p.made) },
                  { name: "Shipped", color: "var(--ps-compute)", values: stats.referrals!.series.map((p) => p.qualified) },
                ]}
                tips={stats.referrals!.series.map((p) => ({
                  title: span(p),
                  value: `${p.made} referred`,
                  rows: [{ label: "Shipped", value: String(p.qualified), color: "var(--ps-compute)" }],
                }))}
              />
            </Card>
          ),
        },
      ]
    : [];

  return (
    <>
      <StatTiles>
        <StatTile label="Signups" value={stats.signups} hint={change(stats.signupsChange)} />
        <StatTile label="Active builders" value={stats.active} hint={change(stats.activeChange)} />
        <StatTile label="New" value={stats.fresh} hint="First activity in this window" />
        <StatTile label="Returning" value={stats.returning} hint="Active before it too" />
      </StatTiles>

      <Grid className="ps-two" sections={top} />
      <Stalls sections={stalled} />
      <Grid className="ps-two" sections={middle} />
      <Grid className="ps-two" sections={referrals} />
      <p className="text-sm"><TextLink href="/referrals">All referrals</TextLink></p>
      <MarkerNote shown={markers.length > 0 && (activeSum > 0 || referred > 0)} />
      <Missing sections={[...top, ...stalled, ...middle, ...referrals]} />
    </>
  );
}
