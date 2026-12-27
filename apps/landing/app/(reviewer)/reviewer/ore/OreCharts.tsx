import { formatOre, kindLabel } from "@/lib/platform/ledger";
import { ORE_CHART_DAYS, type OreLogFilters, type OrePoint } from "@/lib/platform/ore-log";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { TrendChart } from "../program-stats/charts";
import { dayLabel } from "../program-stats/charts/tips";
import "../program-stats/program-stats.css";

export function OreCharts({ filters, points, kinds }: { filters: OreLogFilters; points: OrePoint[]; kinds: { kind: string; amountOre: number }[] }) {
  const moved = points.some((point) => point.given !== 0 || point.spent !== 0);
  if (!moved && kinds.length === 0) return null;
  return (
    <div className="ore-charts">
      <Card>
        <CardHeader title="Given and spent" action={<span className="hc-caption">{filters.from ? "Picked dates" : `Last ${ORE_CHART_DAYS} days`}, confirmed</span>} />
        {moved ? (
          <TrendChart
            caption="Ore given and spent over time"
            labels={points.map((point) => dayLabel(point.from))}
            height={160}
            series={[
              // Reversals can make a period negative: it is drawn at 0, and the tip keeps the true figure.
              { name: "Given", color: "var(--ore-given)", values: points.map((point) => Math.max(0, point.given)) },
              { name: "Spent", color: "var(--ore-spent)", values: points.map((point) => Math.max(0, point.spent)) },
            ]}
            tips={points.map((point) => ({
              title: point.from === point.to ? dayLabel(point.from) : `${dayLabel(point.from)} to ${dayLabel(point.to)}`,
              value: `${formatOre(point.given)} given`,
              rows: [{ label: "Spent", value: formatOre(point.spent), color: "var(--ore-spent)" }],
            }))}
          />
        ) : (
          <p className="hc-caption text-sm">No Ore moved in these dates.</p>
        )}
      </Card>
      <Card>
        <CardHeader title="By kind" action={<span className="hc-caption">Confirmed, as filtered</span>} />
        <dl className="ore-kinds">
          {kinds.map((row) => (
            <div key={row.kind}>
              <dt>{kindLabel(row.kind)}</dt>
              <dd>{formatOre(row.amountOre, { signed: true })}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
