// The numbers behind the Hackatime tab's charts. Pure. The slices follow Pixl's lib/hackatimeChart.ts (MIT).
import { addDays } from "@/lib/platform/hackatime/rules";
import type { HackatimeDayEvidence } from "./hackatimeEvidence";

export type ShareRow = { name: string; seconds: number };
export type Slice = { label: string; value: number; percent: number };
export const MAX_NAMED_SLICES = 6;

// Shares come from the seconds, so the slices always add up to the total. Rows past the longest six become one "Other" slice.
export function shareSlices(rows: readonly ShareRow[], maxNamed = MAX_NAMED_SLICES): Slice[] {
  const valid = rows
    .filter((row) => Number.isFinite(row.seconds) && row.seconds > 0 && row.name.trim())
    .map((row) => ({ label: row.name.trim(), value: row.seconds }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const total = valid.reduce((sum, row) => sum + row.value, 0);
  const named = valid.slice(0, maxNamed);
  const rest = valid.slice(maxNamed);
  if (rest.length > 0) named.push({ label: `Other (${rest.length})`, value: rest.reduce((sum, row) => sum + row.value, 0) });
  return named.map((row) => ({ ...row, percent: (row.value / total) * 100 }));
}

// One bar: the time coded in a day or a week, split into days with nothing to check and flagged days.
export type CodingBar = { start: string; end: string; seconds: number; flaggedSeconds: number };
export const MAX_DAY_BARS = 60;

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// Every day from the first coded one to the last, with the days without time as gaps. A range over MAX_DAY_BARS is drawn by week,
// in steps of seven days from the first coded day.
export function codingBars(days: readonly HackatimeDayEvidence[]): { unit: "day" | "week"; bars: CodingBar[] } {
  const coded = days.filter((row) => row.seconds > 0).sort((a, b) => a.day.localeCompare(b.day));
  const first = coded[0]?.day;
  const last = coded.at(-1)?.day;
  if (!first || !last) return { unit: "day", bars: [] };
  const span = daysBetween(first, last) + 1;
  const step = span > MAX_DAY_BARS ? 7 : 1;
  const bars: CodingBar[] = Array.from({ length: Math.ceil(span / step) }, (_, index) => {
    const start = addDays(first, index * step);
    return { start, end: addDays(start, step - 1), seconds: 0, flaggedSeconds: 0 };
  });
  for (const row of coded) {
    const bar = bars[Math.floor(daysBetween(first, row.day) / step)];
    bar.seconds += row.seconds;
    if (row.flags.length > 0) bar.flaggedSeconds += row.seconds;
  }
  return { unit: step === 7 ? "week" : "day", bars };
}

export function longestDay(days: readonly HackatimeDayEvidence[]): HackatimeDayEvidence | null {
  return days.reduce<HackatimeDayEvidence | null>((best, row) => (row.seconds > (best?.seconds ?? 0) ? row : best), null);
}

// Splits a sample ship's Hackatime minutes over its journal days in proportion to what each entry logs, so the parts add up exactly.
export function spreadSeconds(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  let passed = 0;
  let given = 0;
  return weights.map((weight) => {
    passed += weight;
    const until = Math.round((total * passed) / sum);
    const part = until - given;
    given = until;
    return part;
  });
}
