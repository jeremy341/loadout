"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import { useReducedMotion } from "motion/react";
import { PieChart } from "@/reviewer-dash/components/charts/pie-chart";
import { PieSlice } from "@/reviewer-dash/components/charts/pie-slice";
import { PieCenter } from "@/reviewer-dash/components/charts/pie-center";
import { BarChart } from "@/reviewer-dash/components/charts/bar-chart";
import { Bar } from "@/reviewer-dash/components/charts/bar";
import { BarXAxis } from "@/reviewer-dash/components/charts/bar-x-axis";
import { Grid } from "@/reviewer-dash/components/charts/grid";
import { ChartTooltip } from "@/reviewer-dash/components/charts/tooltip/chart-tooltip";
import { ChartFillsPattern, FILL_COUNT, FillSwatch } from "@/reviewer-dash/app/_components/ChartFills";

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const theme = { "--foreground": "var(--text)", "--chart-label": "var(--secondary)", "--chart-grid": "var(--border-strong)", "--chart-line-primary": "var(--chart-1)", "--chart-foreground-muted": "var(--muted)", "--card": "var(--surface)", "--muted-foreground": "var(--secondary)" } as CSSProperties;

const enterTransition = { duration: 0.6 };
const reducedTransition = { duration: 0 };

export function BudgetCharts({ kind, rows }: { kind: "obligations" | "expenses" | "months"; rows: { label: string; value: number }[] }) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [hovered, setHovered] = useState<number | null>(null);
  const id = `bud${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const positive = rows.filter((row) => row.value > 0);
  if (!mounted) return <div className="h-64" aria-hidden="true" />;
  if (!positive.length) return <p className="hc-caption py-8">No recorded amounts to chart.</p>;
  if (kind === "months") return <div style={theme}>
    <div className="h-64 w-full" aria-hidden="true">
      <BarChart data={rows.map((row) => ({ name: row.label, usd: row.value / 100 }))} aspectRatio="auto" className="h-full" animationDuration={reduced ? 0 : 650} margin={{ top: 25, right: 20, bottom: 40, left: 20 }}>
        <Grid horizontal numTicksRows={4} />
        <Bar dataKey="usd" fill="var(--chart-1)" valueLabelColor="var(--surface)" animate={!reduced} showValue valueLabelFormatter={(value) => money(value * 100)} />
        <BarXAxis showAllLabels />
        <ChartTooltip rows={(point) => [{ label: "Orders at the internal rate", value: money(Number(point.usd) * 100), color: "var(--chart-1)" }]} />
      </BarChart>
    </div>
    <ul className="my-3 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Monthly supplier costs">{rows.map((row) => <li key={row.label}>{row.label}: <strong>{money(row.value)}</strong></li>)}</ul>
  </div>;
  const data = positive.map((row, i) => ({ ...row, color: i % 2 ? "var(--chart-2)" : "var(--chart-1)" }));
  return <div className="my-4 grid items-center gap-4 min-w-0 sm:grid-cols-[220px_minmax(0,1fr)]" style={theme}>
    <div className="mx-auto h-[220px] w-[220px]" aria-hidden="true">
      <PieChart data={data} size={220} innerRadius={70} padAngle={0.025} cornerRadius={4} hoveredIndex={hovered} onHoverChange={setHovered} enterTransition={reduced ? reducedTransition : enterTransition}>
        <ChartFillsPattern id={id} />
        {data.map((row, i) => <PieSlice key={row.label} index={i} fill={`url(#${id}-${i % FILL_COUNT})`} animate={!reduced} hoverEffect={reduced ? "none" : "grow"} />)}
        <PieCenter defaultLabel={kind === "expenses" ? "Cash sent" : "Reserved"}>{({ value, label }) => <div className="text-center"><div className="text-xl font-medium tabular-nums">{money(value)}</div><div className="hc-caption mt-1 max-w-28 text-xs">{label}</div></div>}</PieCenter>
      </PieChart>
    </div>
    <ul className="space-y-2 text-sm" aria-label={kind === "expenses" ? "Cash expenses in USD" : "Reserves in USD"}>{data.map((row, i) => <li key={row.label}>
      <button type="button" className="flex min-h-8 w-full items-center justify-between gap-3 rounded-[var(--r-tile)] px-2 py-1 text-left hover:bg-[var(--surface-hover)]" onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(i)} onBlur={() => setHovered(null)}>
        <span className="flex items-center gap-2"><FillSwatch id={id} index={i} />{row.label}</span><strong className="tabular-nums">{money(row.value)}</strong>
      </button>
    </li>)}</ul>
  </div>;
}
