"use client";

// The Program stats graphs, hand-drawn in SVG and HTML. Import from "../charts" (tabs) and put them inside a <Card>. Their CSS is
// ../program-stats.css, which page.tsx imports. Every mark gives the same tooltip on hover, focus and tap; each chart is one tab stop
// (arrow keys move), and each carries a screen reader table. Props must be plain data, so server components can pass them.
//
//   Tip            { title, value, share?, change?, rows?: {label, value, color?}[], note? }   one per mark; all strings
//   TrendChart     { caption, labels: string[], series: {name, color, values: number[]}[], tips: Tip[] (one per label),
//                    stacked?: boolean, filled?: boolean, height?: number }   lines, area (filled) or stacked areas; legend if 2+ series
//   BarList        { caption, bars: {name, value, color, tip, label?, fill?}[] }   horizontal bars; `fill` draws that part solid
//   DonutChart     { caption, slices: {name, value, color, tip}[], total: number, unit: string }   share, with a legend
//   MetricColumns  { metrics: {key, label, unit, columns: {name, color, current|null, previous|null, tip}[]}[] }   paired columns
//                  (previous faint) with a measure switch; current null reads "Hidden"
//                  markers?: {at, label, tip}[] on TrendChart labels periods (at = index) with what coincided with them
//
// Colours: var(--ps-tools | --ps-systems | --ps-compute | --ps-hardware | --ps-signups | --ps-other). Words for tips: ./tips.ts.

import { area, arc, curveMonotoneX, line, pie, stack } from "d3-shape";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export type Tip = { title: string; value: string; share?: string; change?: string; rows?: { label: string; value: string; color?: string }[]; note?: string };

const words = (tip: Tip) => [tip.title, tip.value, tip.share, tip.change, ...(tip.rows ?? []).map((r) => `${r.label} ${r.value}`), tip.note].filter(Boolean).join(", ");

function useMarks(count: number) {
  const [active, setActive] = useState<number | null>(null);
  const [stop, setStop] = useState(0);
  const refs = useRef<(Element | null)[]>([]);
  const go = (i: number) => (refs.current[(i + count) % count] as HTMLElement | null)?.focus();
  return {
    active: active !== null && active < count ? active : null,
    clear: (event: PointerEvent) => {
      if (event.pointerType === "mouse") setActive(null);
    },
    mark: (i: number, tip: Tip) => ({
      ref: (el: Element | null) => {
        refs.current[i] = el;
      },
      tabIndex: i === Math.min(stop, count - 1) ? 0 : -1,
      role: "img",
      "aria-label": words(tip),
      onPointerEnter: () => setActive(i),
      onPointerDown: () => setActive(i),
      onFocus: () => {
        setStop(i);
        setActive(i);
      },
      onBlur: () => setActive(null),
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === "Escape") return setActive(null);
        const next = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: count - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        go(next);
      },
    }),
  };
}

// at: how far across the chart the mark is, 0 to 1. The box opens toward the roomier side so it stays inside its card.
function TipBox({ tip, at, color }: { tip: Tip; at: number; color?: string }) {
  return (
    <div className="ps-tip" aria-hidden="true" style={at > 0.5 ? { right: `${(1 - at) * 100}%`, marginRight: 10 } : { left: `${at * 100}%`, marginLeft: 10 }}>
      <p className="ps-tip-title">
        {color && <span className="ps-key" style={{ background: color }} />}
        {tip.title}
      </p>
      <p className="ps-tip-value">{tip.value}</p>
      {tip.share && <p>{tip.share}</p>}
      {tip.change && <p>{tip.change}</p>}
      {tip.rows && tip.rows.length > 0 && (
        <ul>
          {tip.rows.map((row) => (
            <li key={row.label}>
              <span>
                {row.color && <span className="ps-key" style={{ background: row.color }} />}
                {row.label}
              </span>
              <span>{row.value}</span>
            </li>
          ))}
        </ul>
      )}
      {tip.note && <p className="ps-tip-note">{tip.note}</p>}
    </div>
  );
}

function Fallback({ caption, tips }: { caption: string; tips: Tip[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <tbody>
          {tips.map((tip, i) => (
            <tr key={i}>
              <td>{words(tip)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useHighlight() {
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  return { lit: hover ?? pinned, setHover, pinned, pin: (name: string) => setPinned((was) => (was === name ? null : name)) };
}

function Legend({ items, state }: { items: { name: string; color: string }[]; state: ReturnType<typeof useHighlight> }) {
  return (
    <ul className="ps-legend">
      {items.map((item) => (
        <li key={item.name}>
          <button
            type="button"
            aria-pressed={state.pinned === item.name}
            data-dim={(state.lit !== null && state.lit !== item.name) || undefined}
            onPointerEnter={() => state.setHover(item.name)}
            onPointerLeave={() => state.setHover(null)}
            onFocus={() => state.setHover(item.name)}
            onBlur={() => state.setHover(null)}
            onClick={() => state.pin(item.name)}
          >
            <span className="ps-key" style={{ background: item.color }} />
            {item.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => entry && setWidth(Math.max(1, entry.contentRect.width)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

// The top of a value axis: at most four whole steps of 1, 2 or 5 times a power of ten.
function ticksFor(peak: number): number[] {
  let step = 1;
  for (let i = 0; step * 4 < peak; i++) step *= i % 3 === 1 ? 2.5 : 2;
  const max = step * Math.max(1, Math.ceil(peak / step));
  return Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
}

export type Series = { name: string; color: string; values: number[] };

// Lines, or stacked areas, over time. One hit column per point, so the reader never has to find a 2px line.
export type Marker = { at: number; label: string; tip: Tip };

// A row of small labels under the plot, one per marked period, with its own tab stop.
function Markers({ markers, x, width }: { markers: Marker[]; x: (i: number) => number; width: number }) {
  const marks = useMarks(markers.length);
  const hit = marks.active;
  return (
    <div className="ps-markers" onPointerLeave={marks.clear}>
      {markers.map((marker, i) => (
        <span key={marker.at} {...marks.mark(i, marker.tip)} className="ps-marker" style={{ left: x(marker.at) }}>
          {marker.label}
        </span>
      ))}
      {hit !== null && <TipBox tip={markers[hit]!.tip} at={x(markers[hit]!.at) / width} />}
    </div>
  );
}

export function TrendChart({ caption, labels, series, tips, stacked = false, filled = false, height = 150, markers = [] }: { caption: string; labels: string[]; series: Series[]; tips: Tip[]; stacked?: boolean; filled?: boolean; height?: number; markers?: Marker[] }) {
  const { ref, width } = useWidth();
  const marks = useMarks(labels.length);
  const highlight = useHighlight();
  const rows = labels.map((_, i) => Object.fromEntries(series.map((s) => [s.name, s.values[i] ?? 0])) as Record<string, number>);
  const layers = stacked ? stack<Record<string, number>>().keys(series.map((s) => s.name))(rows) : null;
  const peak = Math.max(1, ...(stacked ? rows.map((r) => Object.values(r).reduce((a, b) => a + b, 0)) : series.flatMap((s) => s.values)));
  const ticks = ticksFor(peak);
  const max = ticks.at(-1)!;
  const left = Math.max(28, String(max).length * 7 + 12);
  // One period makes no line: it is drawn as bars in the middle of the plot.
  const single = labels.length === 1;
  const plot = Math.max(0, width - left - 6);
  const step = plot / Math.max(1, labels.length - 1);
  const x = (i: number) => left + (single ? plot / 2 : i * step);
  const bar = Math.min(48, plot / Math.max(1, stacked ? 1 : series.length));
  const y = (v: number) => 6 + (height - 12) * (1 - v / max);
  const spans = series.map((s, k) => labels.map((_, i): [number, number] => (layers ? [layers[k]![i]![0], layers[k]![i]![1]] : [0, s.values[i] ?? 0])));
  const hit = marks.active;

  return (
    <div className="ps-chartbox">
      {series.length > 1 && <Legend items={series} state={highlight} />}
      <div ref={ref} className="ps-plot" onPointerLeave={marks.clear}>
        <svg width={width} height={height} className="ps-svg">
          {ticks.map((tick) => (
            <g key={tick} aria-hidden="true">
              <line x1={left} x2={width - 6} y1={y(tick)} y2={y(tick)} className="ps-grid" />
              <text x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end" className="ps-tick">
                {tick}
              </text>
            </g>
          ))}
          {series.map((s, k) => (
            <g key={s.name} className="ps-series" aria-hidden="true" data-dim={(highlight.lit !== null && highlight.lit !== s.name) || undefined}>
              {single && (
                <rect x={x(0) + (stacked ? -bar / 2 : (k - series.length / 2) * bar + 1)} width={Math.max(0, stacked ? bar : bar - 2)} y={y(spans[k]![0]![1])} height={Math.max(0, y(spans[k]![0]![0]) - y(spans[k]![0]![1]))} fill={s.color} />
              )}
              {!single && (filled || stacked) && (
                <path d={area<[number, number]>().x((_, i) => x(i)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(curveMonotoneX)(spans[k]!) ?? ""} fill={s.color} className={stacked ? "ps-area-solid" : "ps-area-soft"} />
              )}
              {!single && <path d={line<[number, number]>().x((_, i) => x(i)).y((d) => y(d[1])).curve(curveMonotoneX)(spans[k]!) ?? ""} stroke={s.color} className="ps-stroke" />}
            </g>
          ))}
          {markers.map((marker) => (
            <line key={marker.at} aria-hidden="true" x1={x(marker.at)} x2={x(marker.at)} y1={6} y2={height - 6} className="ps-markline" />
          ))}
          {hit !== null && !single && (
            <g aria-hidden="true">
              <line x1={x(hit)} x2={x(hit)} y1={6} y2={height - 6} className="ps-cross" />
              {series.map((s, k) => (!stacked || (s.values[hit] ?? 0) > 0 ? <circle key={s.name} cx={x(hit)} cy={y(spans[k]![hit]![1])} r={4} fill={s.color} className="ps-dot" /> : null))}
            </g>
          )}
          {labels.map((label, i) => (
            <rect key={`${label}-${i}`} {...marks.mark(i, tips[i]!)} x={x(i) - step / 2} y={0} width={step} height={height} className="ps-hit" />
          ))}
        </svg>
        {hit !== null && <TipBox tip={tips[hit]!} at={x(hit) / width} />}
      </div>
      {markers.length > 0 && <Markers markers={markers} x={x} width={width} />}
      <p className="ps-axis" data-single={single || undefined} aria-hidden="true">
        <span>{labels[0]}</span>
        {labels.length > 2 && <span>{labels[Math.floor((labels.length - 1) / 2)]}</span>}
        {!single && <span>{labels.at(-1)}</span>}
      </p>
      <Fallback caption={caption} tips={tips} />
      {markers.length > 0 && <Fallback caption={`${caption}: coincided with`} tips={markers.map((m) => ({ ...m.tip, title: `${labels[m.at]}: ${m.tip.title}` }))} />}
    </div>
  );
}

export type Slice = { name: string; value: number; color: string; tip: Tip };

export function DonutChart({ caption, slices, total, unit }: { caption: string; slices: Slice[]; total: number; unit: string }) {
  const marks = useMarks(slices.length);
  const highlight = useHighlight();
  const arcs = pie<Slice>().value((s) => s.value).sort(null)(slices);
  const ring = arc<{ startAngle: number; endAngle: number; padAngle: number }>().innerRadius(44).outerRadius(66).cornerRadius(3);
  const pad = slices.length > 1 ? 0.025 : 0;
  const hit = marks.active;
  const lit = hit !== null ? slices[hit]!.name : highlight.lit;

  return (
    <div className="ps-donut" onPointerLeave={marks.clear}>
      <div className="ps-plot ps-ring">
        <svg viewBox="-72 -72 144 144" width={144} height={144} className="ps-svg">
          {arcs.map((a, i) => (
            <path key={a.data.name} {...marks.mark(i, a.data.tip)} d={ring({ startAngle: a.startAngle, endAngle: a.endAngle, padAngle: pad }) ?? ""} fill={a.data.color} className="ps-slice" data-dim={(lit !== null && lit !== a.data.name) || undefined} />
          ))}
          <text textAnchor="middle" dy="0.05em" className="ps-total" aria-hidden="true">
            {total}
          </text>
          <text textAnchor="middle" dy="1.5em" className="ps-tick" aria-hidden="true">
            {unit}
          </text>
        </svg>
        {hit !== null && <TipBox tip={slices[hit]!.tip} at={0.9} color={slices[hit]!.color} />}
      </div>
      <Legend items={slices} state={highlight} />
      <Fallback caption={caption} tips={slices.map((s) => s.tip)} />
    </div>
  );
}

export type Bar = { name: string; value: number; color: string; tip: Tip; label?: string; fill?: number };

// Horizontal bars. With `fill`, the bar is the whole (value) and the solid part is that much of it.
export function BarList({ caption, bars }: { caption: string; bars: Bar[] }) {
  const marks = useMarks(bars.length);
  const peak = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="ps-chartbox">
      <ul className="ps-hbars" onPointerLeave={marks.clear}>
        {bars.map((bar, i) => (
          <li key={bar.name}>
            <div {...marks.mark(i, bar.tip)} className="ps-hbar" data-dim={(marks.active !== null && marks.active !== i) || undefined}>
              <span className="ps-hname">{bar.name}</span>
              <span className="ps-htrack">
                <span className="ps-hfill" data-part={bar.fill !== undefined || undefined} style={{ width: `${(bar.value / peak) * 100}%`, ["--bar" as string]: bar.color }}>
                  {bar.fill !== undefined && <span style={{ width: `${bar.value ? (bar.fill / bar.value) * 100 : 0}%` }} />}
                </span>
              </span>
              <span className="ps-hvalue">{bar.label ?? bar.value}</span>
            </div>
            {marks.active === i && <TipBox tip={bar.tip} at={0.55} color={bar.color} />}
          </li>
        ))}
      </ul>
      <Fallback caption={caption} tips={bars.map((b) => b.tip)} />
    </div>
  );
}

export type Column = { name: string; color: string; current: number | null; previous: number | null; tip: Tip };
export type Metric = { key: string; label: string; unit: string; columns: Column[] };

// One pair of columns per track (the window before, faint, then this one), for whichever measure is picked.
export function MetricColumns({ metrics, actions }: { metrics: Metric[]; actions?: ReactNode }) {
  const [key, setKey] = useState(metrics[0]!.key);
  const metric = metrics.find((m) => m.key === key) ?? metrics[0]!;
  const marks = useMarks(metric.columns.length);
  const highlight = useHighlight();
  const peak = Math.max(1, ...metric.columns.flatMap((c) => [c.current ?? 0, c.previous ?? 0]));
  const ticks = metric.unit === "%" ? [0, 25, 50, 75, 100] : ticksFor(peak);
  const max = ticks.at(-1)!;
  const height = (value: number | null) => `${((value ?? 0) / max) * 100}%`;

  return (
    <div className="ps-chartbox">
      <div className="ps-switch" role="group" aria-label="Measure">
        {metrics.map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === key} onClick={() => setKey(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="ps-cols">
        <div className="ps-scale" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / max) * 100}%` }}>
              {tick}
              {metric.unit}
            </span>
          ))}
        </div>
        <div className="ps-colarea" onPointerLeave={marks.clear}>
          {ticks.map((tick) => (
            <span key={tick} className="ps-gridline" aria-hidden="true" style={{ bottom: `${(tick / max) * 100}%` }} />
          ))}
          {metric.columns.map((col, i) => (
            <div key={col.name} {...marks.mark(i, col.tip)} className="ps-group" data-dim={(highlight.lit !== null && highlight.lit !== col.name) || undefined}>
              {col.current === null ? (
                <span className="ps-none">Hidden</span>
              ) : (
                <>
                  <span className="ps-column ps-before" style={{ height: height(col.previous), background: col.color }} />
                  <span className="ps-column" style={{ height: height(col.current), background: col.color }} />
                </>
              )}
            </div>
          ))}
          {marks.active !== null && <TipBox tip={metric.columns[marks.active]!.tip} at={(marks.active + 0.5) / metric.columns.length} color={metric.columns[marks.active]!.color} />}
        </div>
        <div className="ps-colnames" aria-hidden="true">
          {metric.columns.map((col) => (
            <span key={col.name}>{col.name}</span>
          ))}
        </div>
      </div>
      <div className="ps-foot">
        <Legend items={metric.columns} state={highlight} />
        {actions}
      </div>
      <Fallback caption={metric.label} tips={metric.columns.map((c) => c.tip)} />
    </div>
  );
}
