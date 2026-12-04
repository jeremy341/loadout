import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
import { ago, dayKeyInZone, formatDate, nextAt, tzOffsetMinutes } from "../src/util/dates.js";

// Date plumbing (SPEC §1.9 scheduling, §4.6 "no launch date"). The two properties worth locking are
// that a day key follows the *zone* and not the server's clock, and that no part of this file can be
// used to answer "has it launched" — there is nothing here to answer it with.

test("formatDate renders in UTC, never in the machine's zone", () => {
  // The same instant has to render identically on a laptop in Berlin and a runner in California, or
  // "reviewed on 5 Mar" means different days depending on where the bot runs.
  const at = new Date("2026-03-05T23:30:00Z");
  assert.equal(formatDate(at), "Mar 5, 2026");
  assert.notEqual(formatDate(at), "Mar 6, 2026");
  assert.equal(formatDate(0, { year: "numeric", month: "short", day: "2-digit" }), "Jan 01, 1970");
  assert.equal(formatDate("2026-03-05"), "Mar 5, 2026");
});

test("formatDate returns empty for junk instead of Invalid Date", () => {
  // An empty string renders as nothing in a card; "Invalid Date" renders as a bug report.
  assert.equal(formatDate("not a date"), "");
  assert.equal(formatDate(Number.NaN), "");
  assert.equal(formatDate(undefined as unknown as string), "");
});

test("ago buckets upward and never goes negative", () => {
  const now = Date.now();
  assert.equal(ago(now, now), "0s ago");
  assert.equal(ago(now - 59_000, now), "59s ago");
  assert.equal(ago(now - 60_000, now), "1m ago");
  assert.equal(ago(now - 3_600_000, now), "1h ago");
  assert.equal(ago(now - 49 * 3_600_000, now), "2d ago");
  // A clock skew (a message ts slightly in the future) must not produce "-3s ago".
  assert.equal(ago(now + 10_000, now), "0s ago");
});

test("tzOffsetMinutes resolves through Intl, so DST needs no table", () => {
  const jan = new Date("2026-01-15T00:00:00Z");
  const jul = new Date("2026-07-15T00:00:00Z");
  assert.equal(tzOffsetMinutes("UTC", jan), 0);
  assert.equal(tzOffsetMinutes("Europe/Berlin", jan), 60);
  assert.equal(tzOffsetMinutes("Europe/Berlin", jul), 120, "the summer offset is wrong");
  assert.equal(tzOffsetMinutes("America/Los_Angeles", jan), -480);
  // `hour % 24` guards this: en-US can render midnight as "24", which would read as +1440 or -1440
  // twice a day, and a schedule off by a full day is the bug that hides until the digest misfires.
  for (const tz of ["Europe/Berlin", "UTC", "Asia/Tokyo", "America/New_York"]) {
    for (const at of [new Date("2026-03-05T00:00:00Z"), new Date("2026-03-05T12:00:00Z"), new Date("2026-08-01T23:59:59Z")]) {
      const off = tzOffsetMinutes(tz, at);
      assert.ok(off > -1440 && off < 1440, `${tz} at ${at.toISOString()} resolved to ${off} minutes`);
      assert.ok(Number.isInteger(off) || Math.abs(off) % 15 === 0 || Math.abs(off) % 30 === 0, `${tz} gave a non-zone offset ${off}`);
    }
  }
});

test("an unknown zone degrades to UTC rather than throwing at boot", () => {
  // A typo in HANNES_COMPACT_TZ must not stop the process; the digest then runs on UTC, which is
  // wrong by hours and correct by days.
  const at = new Date("2026-01-15T00:00:00Z");
  assert.equal(tzOffsetMinutes("Mars/Olympus", at), 0);
  assert.match(dayKeyInZone("Mars/Olympus", at), /^\d{4}-\d{2}-\d{2}$/);
});

test("dayKeyInZone is the day the builders see, not the server's", () => {
  // 23:30Z on the 15th is the 16th in Berlin. A digest keyed on the UTC date would file yesterday's
  // work under today, and the upsert would then overwrite the wrong row.
  const at = new Date("2026-01-15T23:30:00Z");
  assert.equal(dayKeyInZone("Europe/Berlin", at), "2026-01-16");
  assert.equal(dayKeyInZone("UTC", at), "2026-01-15");
  assert.equal(dayKeyInZone("America/Los_Angeles", at), "2026-01-15");
  assert.match(dayKeyInZone("Europe/Berlin", at), /^\d{4}-\d{2}-\d{2}$/, "compact_date needs a zero-padded ISO key");
});

test("nextAt always returns a future instant at the right wall clock", () => {
  const now = new Date("2026-03-05T09:00:00Z");
  const next = nextAt(0, 5, "Europe/Berlin", now);
  assert.ok(next.getTime() > now.getTime(), "the next occurrence was in the past");
  // 00:05 in Berlin on the 5th is 23:05Z on the 4th/5th boundary — CET is +60 here.
  assert.equal(dayKeyInZone("Europe/Berlin", next), "2026-03-06");
  assert.equal(formatWall(next, "Europe/Berlin"), "00:05");

  // Already past today's time: it rolls to tomorrow, not backwards.
  const later = new Date("2026-03-05T09:30:00Z");
  const rolled = nextAt(9, 0, "Europe/Berlin", later);
  assert.ok(rolled.getTime() > later.getTime());
  assert.equal(dayKeyInZone("Europe/Berlin", rolled), "2026-03-06");
  assert.equal(formatWall(rolled, "Europe/Berlin"), "09:00");
});

test("on a DST change day the schedule stays on the same calendar day", () => {
  // The documented caveat (SPEC §1.9): the offset is taken at check time, so the fire time can land
  // an hour early or late on the two shift days a year. What must never happen is a jump to another
  // date, because "yesterday's digest" is the only thing that would break.
  const dstDay = new Date("2026-03-29T05:00:00Z"); // the night Europe/Berlin shifted to summer time
  const next = nextAt(0, 5, "Europe/Berlin", dstDay);
  assert.ok(next.getTime() > dstDay.getTime());
  assert.ok(next.getTime() - dstDay.getTime() < 24 * 3_600_000, `scheduled ${((next.getTime() - dstDay.getTime()) / 3_600_000).toFixed(1)}h out`);
  assert.equal(formatWall(next, "Europe/Berlin"), "00:05");
});

test("the module cannot ask whether the program has launched", () => {
  // §4.6 and §0.5: LOADOUT has no published launch date, so the port dropped `launchDate`,
  // `hasLaunched()`, `submissionDeadline` and `hackatimeCutoff`. A helper that asks the question
  // cannot exist without inventing an answer, and someone will try to add one back "temporarily".
  // Comments are stripped because the header of this very file is *about* those names: it lists what
  // the port deleted. Scanning prose would make the guard fail on the explanation of itself.
  const src = readFileSync(join(HERE, "..", "src", "util", "dates.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/.*$/gm, " ");
  assert.doesNotMatch(src, /\b(?:launch|deadline|cutoff|kickoff|opens?On)\w*\s*(?:=|:\s*(?:Date|number|string)|\()/i, "a launch concept came back into util/dates.ts");
  assert.doesNotMatch(src, /new Date\("?20\d\d/, "a literal date constant in the date helper is an invented schedule");
});

/** Wall-clock HH:MM in a zone, with `hourCycle: "h23"` so midnight is "00" and not "24". */
function formatWall(at: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("hour")}:${get("minute")}`;
}
