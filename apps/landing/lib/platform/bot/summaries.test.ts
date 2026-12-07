import { describe, expect, test } from "bun:test";
import {
  checkDay,
  dayStart,
  parseSummaryDelete,
  parseSummaryGet,
  parseSummaryPut,
  SUMMARY_BULLET_MAX,
  SUMMARY_BULLETS_MAX,
  SUMMARY_RETENTION_DAYS,
  summaryCutoff,
  summaryView,
} from "./summaries";

const CHANNEL = "C0123456789";
const ADMIN = "U9876543210";
const url = (query: string) => new URL(`http://localhost/api/internal/bot/summaries${query}`);

describe("checkDay", () => {
  test("accepts a real calendar day in YYYY-MM-DD form", () => {
    expect(checkDay("2026-12-07", "day")).toEqual({ ok: true, value: "2026-12-07" });
    expect(checkDay("2028-02-29", "day").ok).toBe(true);
  });

  test("refuses days that do not exist and other shapes", () => {
    expect(checkDay("2026-02-31", "day").ok).toBe(false);
    expect(checkDay("2025-02-29", "day").ok).toBe(false);
    expect(checkDay("2026-12-7", "day").ok).toBe(false);
    expect(checkDay("2026-12-07T00:00", "day").ok).toBe(false);
    expect(checkDay(20261207, "day").ok).toBe(false);
  });
});

describe("parseSummaryGet", () => {
  test("needs a channel and a day, and refuses other keys", () => {
    expect(parseSummaryGet(url(`?channelId=${CHANNEL}&day=2026-12-07`))).toEqual({
      ok: true,
      value: { channelId: CHANNEL, day: "2026-12-07" },
    });
    expect(parseSummaryGet(url(`?channelId=${CHANNEL}`)).ok).toBe(false);
    expect(parseSummaryGet(url(`?channelId=${CHANNEL}&day=2026-12-07&x=1`)).ok).toBe(false);
  });

  test("refuses a person id where a channel belongs", () => {
    expect(parseSummaryGet(url("?channelId=U0123456789&day=2026-12-07")).ok).toBe(false);
  });
});

describe("parseSummaryPut", () => {
  const bullet = "Two people asked about the hardware track";

  test("accepts one to ten bullets", () => {
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: [bullet] }).ok).toBe(true);
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: Array(SUMMARY_BULLETS_MAX).fill(bullet) }).ok).toBe(true);
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: [] }).ok).toBe(false);
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: Array(SUMMARY_BULLETS_MAX + 1).fill(bullet) }).ok).toBe(false);
  });

  test("refuses a bullet over 300 characters, a blank bullet and an unknown field", () => {
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: ["x".repeat(SUMMARY_BULLET_MAX + 1)] }).ok).toBe(false);
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: [" "] }).ok).toBe(false);
    expect(parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: [bullet], text: "raw" }).ok).toBe(false);
  });

  test("scrubs names and handles out of each bullet", () => {
    const out = parseSummaryPut({ channelId: CHANNEL, day: "2026-12-07", bullets: ["Ask Alex Smith about @alexbuilds"] });
    expect(out.ok && out.value.bullets).toEqual(["Ask [name] about [handle]"]);
  });
});

describe("parseSummaryDelete", () => {
  test("an admin deletes one channel, with an optional day", () => {
    expect(parseSummaryDelete({ adminSlackId: ADMIN, channelId: CHANNEL })).toEqual({
      ok: true,
      value: { adminSlackId: ADMIN, channelId: CHANNEL, day: null },
    });
    expect(parseSummaryDelete({ adminSlackId: ADMIN, channelId: CHANNEL, day: "2026-12-07" }).ok).toBe(true);
    expect(parseSummaryDelete({ adminSlackId: ADMIN, channelId: CHANNEL, day: "2026-13-01" }).ok).toBe(false);
    expect(parseSummaryDelete({ adminSlackId: "nobody", channelId: CHANNEL }).ok).toBe(false);
  });
});

describe("retention and views", () => {
  test("summaries are kept 60 days", () => {
    expect(SUMMARY_RETENTION_DAYS).toBe(60);
  });

  test("the cutoff is 60 UTC days before today, and a summary day maps to midnight UTC", () => {
    expect(summaryCutoff(new Date("2026-12-07T15:30:00.000Z")).toISOString()).toBe("2026-10-08T00:00:00.000Z");
    expect(dayStart("2026-12-07").toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });

  test("the view shows bullets and creation time", () => {
    const view = summaryView({ bullets: ["a"], createdAt: new Date("2026-12-07T20:00:00.000Z") });
    expect(view).toEqual({ bullets: ["a"], createdAt: "2026-12-07T20:00:00.000Z" });
  });
});
