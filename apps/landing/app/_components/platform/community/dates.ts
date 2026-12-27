// Dates on the Community page, written without a guess about the reader's clock: the day, month and year in words. A note or an
// event always reads the same wherever it is opened.
export function utcDay(date: Date): string {
  return `${date.getUTCDate()} ${date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${date.getUTCFullYear()}`;
}
