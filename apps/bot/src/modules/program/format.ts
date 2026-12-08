// Formats calculator output as Slack mrkdwn, keeping unavailable quantities explicit.
// steps is the plain-words account of how the figure was reached: no formulas, no code.
export type ResultLine = { title: string; value: number | null; unit: string; provisional?: boolean; steps?: string };

export const PROVISIONAL_NOTE = "These are provisional working values from the draft Docs, not final.";

// A non-finite number is never printed ("NaN", "Infinity", "∞"); it shows as a dash.
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

export function formatResult(line: ResultLine): string {
  if (line.value === null || !Number.isFinite(line.value)) return `*${line.title}:* not published yet`;
  const label = line.provisional ? " (provisional)" : "";
  const steps = line.steps ? `\n${line.steps}` : "";
  const note = line.provisional ? `\n_${PROVISIONAL_NOTE}_` : "";
  return `*${line.title}:* ${formatNumber(line.value)} ${line.unit}${label}${steps}${note}`;
}
