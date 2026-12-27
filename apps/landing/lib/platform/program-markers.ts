// The event and news markers on the Program stats time charts. A marker says that something was on the same day or week as the
// figures, never that it caused them. Server only (loadChartMarks uses the database); markersOn is pure.
import { db } from "./db";

export type Mark = { kind: "event" | "news"; title: string; at: Date };
/** A chart period: two inclusive YYYY-MM-DD days, or two instants with `to` excluded. */
export type Period = { from: string | Date; to: string | Date };
export type PeriodMarks = { index: number; marks: (Mark & { day: string })[] };

const DAY_MS = 86_400_000;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const first = (from: string | Date) => (typeof from === "string" ? from : dayKey(from));
const last = (to: string | Date) => (typeof to === "string" ? to : dayKey(new Date(to.getTime() - 1)));

/** The marks of each period that has any. An event counts on the day it starts. */
export function markersOn(periods: readonly Period[], marks: readonly Mark[]): PeriodMarks[] {
  return periods.flatMap((period, index) => {
    const inside = marks.map((mark) => ({ ...mark, day: dayKey(mark.at) })).filter((mark) => mark.day >= first(period.from) && mark.day <= last(period.to));
    return inside.length ? [{ index, marks: inside }] : [];
  });
}

/** Events started (and not stopped) and news published on the days `from` to `to`, up to `clock`, oldest first. */
export async function loadChartMarks(from: string, to: string, clock: Date = new Date()): Promise<Mark[]> {
  const end = new Date(Date.parse(`${to}T00:00:00.000Z`) + DAY_MS);
  const range = { gte: new Date(`${from}T00:00:00.000Z`), lt: end, lte: clock };
  const [events, news] = await Promise.all([
    db().event.findMany({ where: { stoppedAt: null, startsAt: range }, select: { title: true, startsAt: true } }),
    db().news.findMany({ where: { publishedAt: range }, select: { title: true, publishedAt: true } }),
  ]);
  return [
    ...events.map((row) => ({ kind: "event" as const, title: row.title, at: row.startsAt })),
    ...news.map((row) => ({ kind: "news" as const, title: row.title, at: row.publishedAt })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || a.title.localeCompare(b.title));
}
