// Calendar days and local midnights shared by recap and daily summaries.

const BERLIN = "Europe/Berlin";
const DAY_MS = 86_400_000;
const berlinDay = new Intl.DateTimeFormat("en-CA", { timeZone: BERLIN, year: "numeric", month: "2-digit", day: "2-digit" });

type Clock = { year: number; month: number; day: number; hour: number; minute: number; second: number };

// The wall clock in Berlin at this instant, read with Intl so the summer and winter offsets are the zone's own.
function berlinClock(ms: number): Clock {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: BERLIN, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms));
  const read = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: read("year"), month: read("month"), day: read("day"), hour: read("hour"), minute: read("minute"), second: read("second") };
}

// How far Berlin's wall clock runs ahead of UTC at this instant, in milliseconds.
function berlinOffsetMs(ms: number): number {
  const c = berlinClock(ms);
  return Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second) - Math.floor(ms / 1000) * 1000;
}

// Midnight in Berlin today, as an instant. The offset is taken twice so a day with a clock change still lands on midnight.
export function startOfTodayBerlin(nowMs: number): number {
  const c = berlinClock(nowMs);
  const midnightAsUtc = Date.UTC(c.year, c.month - 1, c.day);
  const firstGuess = midnightAsUtc - berlinOffsetMs(midnightAsUtc);
  return midnightAsUtc - berlinOffsetMs(firstGuess);
}

// The calendar day in Berlin that holds this instant, as YYYY-MM-DD.
export function berlinDayOf(ms: number): string {
  return berlinDay.format(new Date(ms));
}

// Adds whole days to a calendar day. Work is done at noon UTC, where no clock change can move the date.
export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T12:00:00.000Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

// Midnight in Berlin at the start of a day. The instant used to find it is noon UTC, which is always inside the same Berlin day.
export function dayStartMs(day: string): number {
  return startOfTodayBerlin(Date.parse(`${day}T12:00:00.000Z`));
}

// The whole Berlin day: from its midnight to the last millisecond before the next midnight. That is 23 or 25 hours on a clock-change day.
// Slack's end of range is inclusive, so the end is one millisecond short of the next midnight.
export function dayWindow(day: string): { oldestMs: number; latestMs: number } {
  return { oldestMs: dayStartMs(day), latestMs: dayStartMs(addDays(day, 1)) - 1 };
}
