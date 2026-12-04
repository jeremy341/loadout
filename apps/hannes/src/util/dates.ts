// Date plumbing.
//
// Ported from `pixorpheus/src/config.generated.ts`, where `formatDate` existed
// "so every app agrees" on how a timestamp renders. That one function is the
// only genuinely reusable thing in that file.
//
// Everything Pixl had around a **launch date** is deliberately absent:
// `launchDate`, `hasLaunched()`, `launchDateLabel()`, `submissionDeadline`,
// `hackatimeCutoff`. LOADOUT has no launch date (§0.5, §4.6), so a helper that
// asks "has it launched" cannot exist in this codebase without inventing one.
// §9 counts this file for it: grepping for a launch concept has to come up empty.

/** UTC-formatted date, locale-aware, no local-timezone drift. */
export function formatDate(
  date: Date | string | number,
  opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
  locale = "en",
): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(d);
  } catch {
    return d.toISOString();
  }
}

/** "3h ago", "2d ago" — short, for lists. */
export function ago(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/**
 * Minutes to add to UTC to reach a named zone, resolved through
 * `Intl.DateTimeFormat` rather than a hardcoded table, so DST is correct without
 * anyone maintaining an offset list.
 *
 * `hour % 24` is not cosmetic: the `en-US` locale can render midnight as "24",
 * which would otherwise produce an off-by-1440 offset twice a day.
 */
export function tzOffsetMinutes(tz: string, at: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
    return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}

/** YYYY-MM-DD as seen in a zone, for the daily-compact upsert key. */
export function dayKeyInZone(tz: string, at: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/**
 * Next wall-clock instant for hour:minute in a zone, as a Date.
 *
 * DST caveat, inherited from the port and still true: the schedule is computed
 * from the offset *at check time*, so on the two days a year the zone shifts, the
 * compact can fire an hour early or late. It stays within the same day, which is
 * the only property anything here depends on.
 */
export function nextAt(hour: number, minute: number, tz: string, now = new Date()): Date {
  const offset = tzOffsetMinutes(tz, now);
  const local = new Date(now.getTime() + offset * 60_000);
  const target = new Date(local);
  target.setUTCHours(hour, minute, 0, 0);
  if (target.getTime() <= local.getTime()) target.setUTCDate(target.getUTCDate() + 1);
  return new Date(target.getTime() - offset * 60_000);
}
