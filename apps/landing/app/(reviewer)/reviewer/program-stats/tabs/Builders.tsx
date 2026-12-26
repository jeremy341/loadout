import { loadBuilderStats } from "@/lib/platform/program-people-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { MIN_GROUP } from "@/lib/platform/program-track-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, TrendChart, type Tip } from "../charts";
import { beforeWords, dayLabel, plural, shareOf, versus } from "../charts/tips";
import { Heatmap } from "./Heatmap";

const day = (date: Date) => dayLabel(date.toISOString().slice(0, 10));
const span = ({ from, to }: { from: Date; to: Date }) => {
  const last = new Date(to.getTime() - 86_400_000);
  return last > from ? `${day(from)} to ${day(last)}` : day(from);
};

export default async function Builders({ range }: { range: StatRange }) {
  const { days } = range;
  const stats = await loadBuilderStats(days, range.end);
  const before = beforeWords(days);
  const change = (by: number | null) => versus(by, before);
  const first = stats.funnel[0]!.count;
  const activeSum = stats.series.reduce((n, p) => n + p.active, 0);
  const levels = stats.levels.reduce((n, band) => n + (band.count ?? 0), 0);

  return (
    <>
      <StatTiles>
        <StatTile label="Signups" value={stats.signups} hint={change(stats.signupsChange)} />
        <StatTile label="Active builders" value={stats.active} hint={change(stats.activeChange)} />
        <StatTile label="New" value={stats.fresh} hint="First activity in this window" />
        <StatTile label="Returning" value={stats.returning} hint="Active before it too" />
      </StatTiles>

      <div className="ps-two">
        <Card>
          <CardHeader title="Funnel" action={<span className="hc-caption">{days === 1 ? "That day's signups" : `Signups in these ${days} days`}, as of now</span>} />
          {first === 0 ? (
            <p className="hc-muted ps-empty">No signups in this window.</p>
          ) : (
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
          )}
        </Card>
        <Card>
          <CardHeader title="Active builders" />
          {activeSum === 0 ? (
            <p className="hc-muted ps-empty">Nobody was active in this window.</p>
          ) : (
            <TrendChart
              key={`${range.from}:${range.to}`}
              caption="Active builders over time, new and returning"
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
          )}
        </Card>
      </div>

      <div className="ps-two">
        <Card>
          <CardHeader title="Retention" action={<span className="hc-caption">By week joined</span>} />
          {stats.retention.every((row) => row.size === null) ? (
            <p className="hc-muted ps-empty">No signup week with {MIN_GROUP} builders yet.</p>
          ) : (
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
          )}
        </Card>
        <Card>
          <CardHeader title="Builders by level" action={<span className="hc-caption">Highest track, now</span>} />
          {stats.levels.every((band) => band.count === 0) ? (
            <p className="hc-muted ps-empty">Nobody has reached level 1 yet.</p>
          ) : (
            <BarList
              key={`${range.from}:${range.to}`}
              caption="Builders by level"
              bars={stats.levels.map((band) => ({
                name: `LV.${band.low} to ${band.high}`,
                value: band.count ?? 0,
                color: "var(--ps-signups)",
                label: band.count === null ? "-" : String(band.count),
                tip: {
                  title: `LV.${band.low} to ${band.high}`,
                  value: band.count === null ? `Fewer than ${MIN_GROUP} builders` : plural(band.count, "builder"),
                  share: band.count === null ? undefined : shareOf(band.count, levels, "those shown"),
                },
              }))}
            />
          )}
        </Card>
      </div>

      {stats.referrals && (
        <Card>
          <CardHeader title="Referrals" action={<span className="hc-caption">{change(stats.referrals.madeChange)}</span>} />
          {stats.referrals.made + stats.referrals.qualified === 0 ? (
            <p className="hc-muted ps-empty">No referrals in this window.</p>
          ) : (
            <TrendChart
              key={`${range.from}:${range.to}`}
              caption="Referrals made and counted over time"
              labels={stats.referrals.series.map((p) => day(p.from))}
              height={120}
              series={[
                { name: "Referred", color: "var(--ps-signups)", values: stats.referrals.series.map((p) => p.made) },
                { name: "Shipped", color: "var(--ps-compute)", values: stats.referrals.series.map((p) => p.qualified) },
              ]}
              tips={stats.referrals.series.map((p) => ({
                title: span(p),
                value: `${p.made} referred`,
                rows: [{ label: "Shipped", value: String(p.qualified), color: "var(--ps-compute)" }],
              }))}
            />
          )}
        </Card>
      )}
    </>
  );
}
