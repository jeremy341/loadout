// The words the graphs share: series colours (../program-stats.css) and how a change reads. Server safe.

const COLORS: Record<string, string> = { Tools: "var(--ps-tools)", Systems: "var(--ps-systems)", Compute: "var(--ps-compute)", Hardware: "var(--ps-hardware)" };

export const trackColor = (track: string) => COLORS[track] ?? "var(--ps-other)";

export const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "the 7 days" or "the day": how a window of this length reads, and the one before it. */
export const windowWords = (days: number) => (days === 1 ? "the day" : `the ${days} days`);
export const beforeWords = (days: number) => `${windowWords(days)} before`;

/** "3 Dec – 9 Dec", or one day; the year is added when either end is outside `year`. */
export function rangeLabel(from: string, to: string, year: string) {
  const outside = !from.startsWith(year) || !to.startsWith(year);
  const day = (value: string) => (outside ? `${dayLabel(value)} ${value.slice(0, 4)}` : dayLabel(value));
  return from === to ? day(from) : `${day(from)} – ${day(to)}`;
}

/** "▲ +3 on 12 Nov", "Same as 12 Nov". Nothing when there is nothing to compare with. */
export function versus(by: number | null, against: string, unit = ""): string | undefined {
  if (by === null) return undefined;
  return by === 0 ? `Same as ${against}` : `${by > 0 ? "▲ +" : "▼ −"}${Math.abs(by)}${unit} on ${against}`;
}

export const shareOf = (value: number, total: number, of: string) => (total > 0 ? `${Math.round((value / total) * 100)}% of ${of}` : undefined);

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
