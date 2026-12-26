"use client";

// Retention by signup week: one row per week joined, one cell per week since. Each cell gives the tooltip the other graphs use on hover,
// focus and tap; the grid is one tab stop and the arrow keys move through it.
import { useRef, useState, type KeyboardEvent } from "react";
import type { Tip } from "../charts";
import "./heatmap.css";

export type HeatRow = { label: string; cells: ({ share: number; tip: Tip } | null)[] };

export function Heatmap({ caption, rows }: { caption: string; rows: HeatRow[] }) {
  const [active, setActive] = useState<[number, number] | null>(null);
  const [stop, setStop] = useState<[number, number]>(() => [Math.max(0, rows.findIndex((row) => row.cells[0])), 0]);
  const refs = useRef(new Map<string, HTMLElement>());
  const weeks = rows[0]?.cells.length ?? 0;
  const tip = active ? rows[active[0]]?.cells[active[1]]?.tip : undefined;
  const words = (t: Tip) => [t.title, t.value, t.share, t.note].filter(Boolean).join(", ");

  const move = (event: KeyboardEvent, r: number, c: number) => {
    if (event.key === "Escape") return setActive(null);
    const by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!by) return;
    event.preventDefault();
    refs.current.get(`${r + by[0]!}-${c + by[1]!}`)?.focus();
  };

  return (
    <div className="ps-plot ps-heat" onPointerLeave={() => setActive(null)}>
      <div className="ps-heatgrid" role="group" aria-label={`${caption}. Use the arrow keys.`} style={{ gridTemplateColumns: `3.5rem repeat(${weeks}, minmax(0, 1fr))` }}>
        {rows.map((row, r) => (
          <div key={row.label} className="ps-heatrow">
            <span className="ps-heatlabel">{row.label}</span>
            {row.cells.map((cell, c) =>
              cell ? (
                <span
                  key={c}
                  ref={(el) => {
                    if (el) refs.current.set(`${r}-${c}`, el);
                    else refs.current.delete(`${r}-${c}`);
                  }}
                  role="img"
                  aria-label={words(cell.tip)}
                  tabIndex={stop[0] === r && stop[1] === c ? 0 : -1}
                  className="ps-cell"
                  style={{ background: `color-mix(in srgb, var(--ps-signups) ${8 + Math.round(cell.share * 0.92)}%, var(--surface))` }}
                  onPointerEnter={() => setActive([r, c])}
                  onPointerDown={() => setActive([r, c])}
                  onFocus={() => {
                    setStop([r, c]);
                    setActive([r, c]);
                  }}
                  onBlur={() => setActive(null)}
                  onKeyDown={(event) => move(event, r, c)}
                />
              ) : (
                <span key={c} aria-hidden="true" />
              ),
            )}
          </div>
        ))}
        <div className="ps-heatrow" aria-hidden="true">
          <span />
          {Array.from({ length: weeks }, (_, i) => (
            <span key={i} className="ps-heatweek">
              {i}
            </span>
          ))}
        </div>
      </div>
      {active && tip && (
        <div className="ps-tip" aria-hidden="true" style={{ top: active[0] * 22 + 24, ...(active[1] > weeks / 2 ? { right: `${(1 - active[1] / weeks) * 100}%` } : { left: `calc(3.5rem + ${((active[1] + 1) / weeks) * 80}%)` }) }}>
          <p className="ps-tip-title">{tip.title}</p>
          <p className="ps-tip-value">{tip.value}</p>
          {tip.share && <p>{tip.share}</p>}
          {tip.note && <p className="ps-tip-note">{tip.note}</p>}
        </div>
      )}
      <p className="ps-heatkey" aria-hidden="true">
        <span>Weeks since joining</span>
        <span className="ps-heatscale">
          0% <i /> 100%
        </span>
      </p>
    </div>
  );
}
