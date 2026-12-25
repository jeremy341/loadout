"use client";

// A series is told apart by its fill pattern and by its label, never by colour alone. Seven fills in LOADOUT's chart colour, each
// readable on the paper and on the graphite surface: solid, hatch, dots, solid gray, crosshatch, light gray, rules.
const INK = { fill: "var(--chart-1)" } as const;
const PAPER = { fill: "var(--surface)" } as const;
const LINE = { stroke: "var(--chart-1)", strokeWidth: 1.6 } as const;
export const FILL_COUNT = 7;

// The name holds "Pattern" so the chart hoists these definitions into its svg (see isPatternDefComponent).
export function ChartFillsPattern({ id }: { id: string }) {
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
export function FillSwatch({ id, index }: { id: string; index: number }) {
  return (
    <svg width="16" height="16" className="shrink-0 rounded-[4px] border border-[var(--border-strong)]" aria-hidden="true">
      <ChartFillsPattern id={`${id}-sw`} />
      <rect width="16" height="16" fill={`url(#${id}-sw-${index % FILL_COUNT})`} />
    </svg>
  );
}
