// Dates on the Community pages, written without a guess about the reader's clock: the day, month and year in words, and a time
// in UTC with the word UTC after it. A note or an event always reads the same wherever it is opened.
export function utcDay(date: Date): string {
  return `${date.getUTCDate()} ${date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${date.getUTCFullYear()}`;
}

// The clock time in UTC as HH:MM.
export function utcClock(date: Date): string {
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}
