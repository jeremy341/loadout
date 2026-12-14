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
import { Badge } from "@/reviewer-dash/app/_ui/ui";

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const theme = { "--foreground": "var(--text)", "--chart-label": "var(--secondary)", "--chart-grid": "var(--border-strong)", "--chart-line-primary": "var(--secondary)", "--chart-foreground-muted": "var(--muted)", "--card": "var(--surface)", "--muted-foreground": "var(--secondary)" } as CSSProperties;

// The staff area is black and white, so a series is told apart by its fill pattern and by its label, never by hue. Seven fills, each
// readable on the white and on the black surface: solid ink, hatch, dots, solid gray, crosshatch, light gray, rules.
const INK = { fill: "var(--text)" } as const;
const PAPER = { fill: "var(--surface)" } as const;
const LINE = { stroke: "var(--text)", strokeWidth: 1.6 } as const;
const SERIES_COUNT = 7;

// The name holds "Pattern" so the chart hoists these definitions into its svg (see isPatternDefComponent).
function BudgetPatterns({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={`${id}-0`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={INK} /></pattern>
      <pattern id={`${id}-1`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" style={PAPER} /><line x1="0" y1="0" x2="0" y2="8" style={LINE} /></pattern>
      <pattern id={`${id}-2`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={PAPER} /><circle cx="4" cy="4" r="1.6" style={INK} /></pattern>
      <pattern id={`${id}-3`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={{ fill: "var(--secondary)" }} /></pattern>
      <pattern id={`${id}-4`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={PAPER} /><path d="M0 0H8M0 0V8" style={LINE} /></pattern>
      <pattern id={`${id}-5`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={{ fill: "var(--muted)" }} /></pattern>
      <pattern id={`${id}-6`} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" style={PAPER} /><line x1="0" y1="2" x2="8" y2="2" style={LINE} /></pattern>
    </defs>
  );
}

// A legend swatch drawn with the same fill as its slice, so the legend and the plot say the same thing.
function Swatch({ id, index }: { id: string; index: number }) {
  return (
    <svg width="16" height="16" className="shrink-0 rounded-[4px] border border-[var(--border-strong)]" aria-hidden="true">
      <BudgetPatterns id={`${id}-sw`} />
      <rect width="16" height="16" fill={`url(#${id}-sw-${index % SERIES_COUNT})`} />
    </svg>
  );
}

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
        <Bar dataKey="usd" fill="var(--secondary)" valueLabelColor="var(--surface)" animate={!reduced} showValue valueLabelFormatter={(value) => money(value * 100)} />
        <BarXAxis showAllLabels />
        <ChartTooltip rows={(point) => [{ label: "Orders at the internal rate", value: money(Number(point.usd) * 100), color: "var(--secondary)" }]} />
      </BarChart>
    </div>
    <ul className="my-3 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Monthly supplier costs">{rows.map((row) => <li key={row.label}>{row.label}: <strong>{money(row.value)}</strong></li>)}</ul>
  </div>;
  const data = positive.map((row, i) => ({ ...row, color: i % 2 ? "var(--secondary)" : "var(--text)" }));
  return <div className="my-4 grid items-center gap-4 min-w-0 sm:grid-cols-[220px_minmax(0,1fr)]" style={theme}>
    <div className="mx-auto h-[220px] w-[220px]" aria-hidden="true">
      <PieChart data={data} size={220} innerRadius={70} padAngle={0.025} cornerRadius={4} hoveredIndex={hovered} onHoverChange={setHovered} enterTransition={reduced ? reducedTransition : enterTransition}>
        <BudgetPatterns id={id} />
        {data.map((row, i) => <PieSlice key={row.label} index={i} fill={`url(#${id}-${i % SERIES_COUNT})`} animate={!reduced} hoverEffect={reduced ? "none" : "grow"} />)}
        <PieCenter defaultLabel={kind === "expenses" ? "Cash sent" : "Reserved"}>{({ value, label }) => <div className="text-center"><div className="text-xl font-medium tabular-nums">{money(value)}</div><div className="hc-caption mt-1 max-w-28 text-xs">{label}</div></div>}</PieCenter>
      </PieChart>
    </div>
    <ul className="space-y-2 text-sm" aria-label={kind === "expenses" ? "Cash expenses in USD" : "Reserves in USD"}>{data.map((row, i) => <li key={row.label}>
      <button type="button" className="flex min-h-8 w-full items-center justify-between gap-3 rounded-[var(--r-tile)] px-2 py-1 text-left hover:bg-[var(--surface-hover)]" onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(i)} onBlur={() => setHovered(null)}>
        <span className="flex items-center gap-2"><Swatch id={id} index={i} />{row.label}</span><strong className="tabular-nums">{money(row.value)}</strong>
      </button>
    </li>)}</ul>
  </div>;
}

export function RemainingBudget({ cashCents, reservedCents }: { cashCents: number | null; reservedCents: number }) {
  const [extra, setExtra] = useState("");
  const valid = extra === "" || (/^\d+(\.\d{0,2})?$/.test(extra) && Number.isFinite(Number(extra)) && Number(extra) <= 1_000_000_000);
  const remaining = cashCents !== null && valid ? cashCents - reservedCents - Math.round(Number(extra || 0) * 100) : null;
  return <div>
    <dl className="space-y-4 text-sm">
      <div className="flex justify-between gap-4"><dt>Cash in HCB</dt><dd className="font-medium tabular-nums">{cashCents === null ? "Unavailable" : money(cashCents)}</dd></div>
      <div className="flex justify-between gap-4"><dt>Reward reserves</dt><dd className="tabular-nums">−{money(reservedCents)}</dd></div>
    </dl>
    <label className="hc-label mt-6" htmlFor="budget-extra">Additional unpaid costs (USD)</label>
    <p id="budget-extra-help" className="hc-caption mt-1 text-xs">Optional scenario for a bounty, invoice or shipping cost not in HCB yet. Blank means no extra scenario cost, not that unknown bills are zero.</p>
    <input id="budget-extra" type="text" inputMode="decimal" placeholder="e.g. 900.00" value={extra} onChange={(event) => setExtra(event.target.value)} aria-invalid={!valid} aria-describedby="budget-extra-help budget-extra-error" className="hc-input mt-2 w-full tabular-nums" />
    <p id="budget-extra-error" className="mt-1 text-sm" role={valid ? undefined : "alert"}>{!valid && "Enter a non-negative USD amount with up to two decimal places."}</p>
    <div className="mt-6 border-t border-current/15 pt-5" aria-live="polite"><p className="hc-caption flex items-center gap-2 text-xs">{extra ? "Remaining after scenario cost" : "Remaining before unknown costs"}{remaining !== null && remaining < 0 ? <Badge tone="danger">Below zero</Badge> : null}</p><p className={`mt-1 text-4xl tabular-nums ${remaining !== null && remaining < 0 ? "hc-problem" : "font-medium"}`}>{remaining === null ? "Unavailable" : money(remaining)}</p></div>
  </div>;
}
