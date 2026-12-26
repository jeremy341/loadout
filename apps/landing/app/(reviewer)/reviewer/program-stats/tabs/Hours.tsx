import { loadHourStats, MIN_GROUP, type Count } from "@/lib/platform/program-review-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart, type Bar, type Slice, type Tip } from "../charts";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus, windowWords } from "../charts/tips";

const value = (n: number | null, unit: string) => (n === null ? "-" : `${n}${unit}`);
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

function Empty({ children }: { children: string }) {
  return <p className="hc-muted ps-empty">{children}</p>;
}

export default async function Hours({ range }: { range: StatRange }) {
  const { days } = range;
  const stats = await loadHourStats(days, range.end);
  const { changes, claim, source } = stats;
  const before = beforeWords(days);
  const none = stats.hidden ? `Fewer than ${MIN_GROUP} builders, so not shown.` : "No approved hours in this window.";
  const spans = stats.buckets.map((b) => (b.from === b.to ? dayLabel(b.from) : `${dayLabel(b.from)} to ${dayLabel(b.to)}`));
  const series = stats.tracks.map((t) => ({ name: t.name, color: trackColor(t.name), values: t.counts }));
  const tips: Tip[] = stats.overTime.map((hours, i) => ({
    title: spans[i]!,
    value: `${hours}h approved`,
    share: shareOf(hours, stats.hours ?? 0, windowWords(days)),
    rows: series.map((s) => ({ label: s.name, value: `${s.values[i]}h`, color: s.color })),
  }));
  const hint = (by: number | null, unit: string) => <span className="ps-change">{versus(by, before, unit)}</span>;

  return (
    <>
      <StatTiles>
        <StatTile label="Approved hours" value={value(stats.hours, "h")} hint={hint(changes.hours, "h")} />
        <StatTile label="Median hours per ship" value={value(stats.medianHours, "h")} hint={hint(changes.medianHours, "h")} />
        <StatTile label="Cut from claims" value={value(stats.cutPercent, "%")} hint={hint(changes.cutPercent, " pts")} />
        <StatTile label="AI-assisted, per reviewers" value={value(stats.aiPercent, "%")} hint={hint(changes.aiPercent, " pts")} />
      </StatTiles>

      <div className="ps-two">
        <Card>
          <CardHeader title="Approved hours" />
          {series.length === 0 ? <Empty>{none}</Empty> : <TrendChart key={`${range.from}:${range.to}`} caption="Approved hours over time by track" labels={stats.buckets.map((b) => dayLabel(b.from))} tips={tips} series={series} stacked height={180} />}
        </Card>
        <Card>
          <CardHeader title="By track" />
          {series.length === 0 ? (
            <Empty>{none}</Empty>
          ) : (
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
          )}
        </Card>
      </div>

      <div className="ps-three">
        <Card>
          <CardHeader title="Hours per ship" />
          {stats.perShip.length === 0 ? <Empty>{none}</Empty> : <BarList caption="Approved ships by hours" bars={bars(stats.perShip, "var(--ps-tools)", (n) => plural(n, "ship"), "approved ships")} />}
        </Card>
        <Card>
          <CardHeader title="Claimed vs approved" />
          {!claim || claim.claimed === 0 ? (
            <Empty>{none}</Empty>
          ) : (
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
          )}
        </Card>
        <Card>
          <CardHeader title="How hours were cut" />
          {stats.cutKinds.length === 0 ? <Empty>No cuts recorded.</Empty> : <BarList caption="Hours cut by kind of decision" bars={bars(stats.cutKinds, "var(--ps-systems)", (n) => `${n}h`, "cut hours")} />}
        </Card>
      </div>

      <div className="ps-two">
        <Card>
          <CardHeader title="Hackatime vs journal" action={<span className="hc-caption">Approved entries</span>} />
          {!source ? (
            <Empty>{none}</Empty>
          ) : (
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
          )}
        </Card>
        <Card>
          <CardHeader title="AI share builders declared" action={<span className="hc-caption">Ships</span>} />
          {stats.declaredAi.length === 0 ? (
            <Empty>Not enough declarations in this window.</Empty>
          ) : (
            <BarList caption="Ships by declared AI share" bars={bars(stats.declaredAi, "var(--ps-signups)", (n) => plural(n, "ship"), "declared ships")} />
          )}
        </Card>
      </div>
    </>
  );
}
