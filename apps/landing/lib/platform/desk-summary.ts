// Pure folds behind the reviewer desk's overview and stats pages. The database readers are in desk-summary-data.ts; these
// functions turn their rows into the figures a page shows, so a count never depends on a fixture.
export type DailyPoint = { date: string; total: number; added: number };

const DAY_MS = 86_400_000;
const utcDay = (date: Date): string => date.toISOString().slice(0, 10);
const utcMidnight = (date: Date): number => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

// The first instant a daily series of `days` days covers, so a reader only fetches rows inside the window.
export function seriesStart(days: number, now: Date): Date {
  return new Date(utcMidnight(now) - (days - 1) * DAY_MS);
}

// One point per UTC day, oldest first. `before` is how many rows existed before the window; `total` is the running count.
export function dailySeries(input: { before: number; dates: readonly Date[]; days: number; now: Date }): DailyPoint[] {
  const added = new Map<string, number>();
  for (const date of input.dates) added.set(utcDay(date), (added.get(utcDay(date)) ?? 0) + 1);
  const first = seriesStart(input.days, input.now).getTime();
  let total = input.before;
  return Array.from({ length: input.days }, (_, index) => {
    const date = utcDay(new Date(first + index * DAY_MS));
    const day = added.get(date) ?? 0;
    total += day;
    return { date, total, added: day };
  });
}
