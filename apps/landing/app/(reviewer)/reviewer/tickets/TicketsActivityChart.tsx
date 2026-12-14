"use client";

import { useReducedMotion } from "motion/react";
import { AreaChart, Area } from "@/reviewer-dash/components/charts/area-chart";
import { Grid } from "@/reviewer-dash/components/charts/grid";
import { XAxis } from "@/reviewer-dash/components/charts/x-axis";
import { YAxis } from "@/reviewer-dash/components/charts/y-axis";
import { ChartTooltip } from "@/reviewer-dash/components/charts/tooltip/chart-tooltip";
import type { ActivityPoint } from "@/reviewer-dash/lib/tickets";
import { chartUtcDate, dateLabel } from "@/reviewer-dash/lib/bklitDates";
import { BKLIT_THEME } from "@/reviewer-dash/app/_components/bklitTheme";

// Two series on one plot, so they differ by line style as well as tone: created is a solid ink line, resolved a dashed gray one. The
// legend draws the same line, and the data table below carries every number.
const SERIES = [
  { key: "created", label: "Created", color: "var(--text)", dash: undefined, fillOpacity: 0.14 },
  { key: "resolved", label: "Resolved", color: "var(--muted)", dash: "5,4", fillOpacity: 0.06 },
] as const;

export function TicketsActivityChart({ points }: { points: ActivityPoint[] }) {
  const reduced = useReducedMotion();
  const labels = points.map((p) => dateLabel(p.date));
  const data = points.map((p) => ({ ...p, date: chartUtcDate(p.date) }));
  return (
    <div>
      <div className="h-[220px] w-full" style={BKLIT_THEME} aria-hidden="true">
        {data.length === 0 ? (
          <div className="hc-muted flex h-full items-center justify-center text-sm">No ticket activity yet</div>
        ) : (
          <AreaChart data={data} xDataKey="date" aspectRatio="auto" className="h-full"
            animationDuration={reduced ? 0 : 650} margin={{ top: 14, right: 16, bottom: 32, left: 48 }}>
            <Grid horizontal numTicksRows={4} />
            {SERIES.map((s) => (
              <Area key={s.key} dataKey={s.key} stroke={s.color} fill={s.color}
                fillOpacity={s.fillOpacity} animate={!reduced}
                {...(s.dash ? { dashFromIndex: 0, dashArray: s.dash } : {})} />
            ))}
            <XAxis numTicks={3} labels={labels} />
            <YAxis numTicks={4} formatLargeNumbers={false} />
            <ChartTooltip dateLabels={labels} rows={(point) => SERIES.map((s) => ({
              label: s.label, color: s.color, value: Number(point[s.key] ?? 0),
            }))} />
          </AreaChart>
        )}
      </div>
      <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs" aria-label="Ticket activity legend">
        {SERIES.map((s) => <li key={s.key} className="flex items-center gap-2">
          <svg width="22" height="8" aria-hidden="true">
            <line x1="1" y1="4" x2="21" y2="4" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeDasharray={s.dash} />
          </svg>
          <span>{s.label}</span>
        </li>)}
      </ul>
      <table className="sr-only"><caption>Daily ticket activity</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Created</th><th scope="col">Resolved</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.date}><td>{dateLabel(p.date)}</td><td>{p.created}</td><td>{p.resolved}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
