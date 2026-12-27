import type { EventRow } from "@/lib/platform/community-data";

// The times an event runs, in UTC with no invented zone.

const day = (date: Date): string => date.toLocaleString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const clock = (date: Date): string => date.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

// "19:32 to 21:32 UTC" when the event ends the same day, "from 19:32 UTC" when it has no end time, and the end date and clock
// when it ends on another day.
export function eventTimes(event: Pick<EventRow, "startsAt" | "endsAt">): string {
  if (!event.endsAt) return `from ${clock(event.startsAt)} UTC`;
  if (event.endsAt.toISOString().slice(0, 10) === event.startsAt.toISOString().slice(0, 10)) return `${clock(event.startsAt)} to ${clock(event.endsAt)} UTC`;
  return `${clock(event.startsAt)} UTC to ${day(event.endsAt)} ${clock(event.endsAt)} UTC`;
}

// The stored type is a code ("show_and_tell"); builders read words.
export function eventKindLabel(kind: string): string {
  if (kind === "show_and_tell") return "Show & Tell";
  const words = kind.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
