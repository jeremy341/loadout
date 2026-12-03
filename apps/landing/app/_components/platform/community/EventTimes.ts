import type { EventRow } from "@/lib/platform/community-data";

// The times an event runs, in UTC with no invented zone. The Events list and an event's own page both read from here, so the
// two never disagree about a date.

// "3 Dec": the day and month, for a figure on a card.
export const eventDay = (date: Date): string => `${date.getUTCDate()} ${date.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;

// "3 Dec 2026": the full date, for an event's own page.
export const eventDate = (date: Date): string => date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "19:32": the clock time in UTC.
export const eventClock = (date: Date): string => date.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

// "19:32 to 21:32 UTC" when the event ends the same day, "from 19:32 UTC" when it has no end time, and the end date and clock
// when it ends on another day.
export function eventTimes(event: Pick<EventRow, "startsAt" | "endsAt">): string {
  if (!event.endsAt) return `from ${eventClock(event.startsAt)} UTC`;
  if (eventDate(event.endsAt) === eventDate(event.startsAt)) return `${eventClock(event.startsAt)} to ${eventClock(event.endsAt)} UTC`;
  return `${eventClock(event.startsAt)} UTC to ${eventDay(event.endsAt)} ${eventClock(event.endsAt)} UTC`;
}

// The stored type is a code ("show_and_tell"); builders read words.
export function eventKindLabel(kind: string): string {
  if (kind === "show_and_tell") return "Show & Tell";
  const words = kind.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
