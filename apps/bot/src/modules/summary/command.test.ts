import { describe, expect, test } from "bun:test";
import { addDays, berlinDayOf, dayStartMs, dayWindow, isRealDay, nextDailyRunAt, parseSummaryCommand, summaryRequestOf, summaryRest } from "./command";

const HOUR = 3_600_000;
const config = { botName: "Hannes", helpChannelId: "C_HELP", summaryChannelIds: ["C_SUM"] };

describe("summary words", () => {
  test("compact and yesterday are read when the message starts with the bot's name, in any case", () => {
    expect(summaryRest("Hannes:compact", "Hannes")).toEqual({ word: "compact", rest: "" });
    expect(summaryRest("hannes:YESTERDAY", "Hannes")).toEqual({ word: "yesterday", rest: "" });
    expect(summaryRest("  Hannes:compact delete all", "Hannes")).toEqual({ word: "compact", rest: "delete all" });
  });

  test("the word is matched whole, and the name must come first", () => {
    expect(summaryRest("Hannes:compactor", "Hannes")).toBeNull();
    expect(summaryRest("please Hannes:compact", "Hannes")).toBeNull();
    expect(summaryRest("Hannes:recap 2h", "Hannes")).toBeNull();
  });

  test("parses today, yesterday, delete by day, delete all, and gives the hint for anything else", () => {
    expect(parseSummaryCommand("compact", "")).toEqual({ kind: "today" });
    expect(parseSummaryCommand("yesterday", "")).toEqual({ kind: "yesterday" });
    expect(parseSummaryCommand("compact", "delete 2026-12-06")).toEqual({ kind: "delete", day: "2026-12-06" });
    expect(parseSummaryCommand("compact", "Delete ALL")).toEqual({ kind: "delete_all" });
    expect(parseSummaryCommand("compact", "delete 2026-02-31")).toEqual({ kind: "hint" });
    expect(parseSummaryCommand("compact", "delete")).toEqual({ kind: "hint" });
    expect(parseSummaryCommand("compact", "dance")).toEqual({ kind: "hint" });
    expect(parseSummaryCommand("yesterday", "soon")).toEqual({ kind: "hint" });
  });

  test("a request is only one from a person in a listed channel, never the help channel", () => {
    const person = { user: "U_MEMBER", text: "Hannes:compact" };
    expect(summaryRequestOf({ ...person, channel: "C_SUM" }, config)).toEqual({ word: "compact", rest: "" });
    expect(summaryRequestOf({ ...person, channel: "C_OTHER" }, config)).toBeNull();
    expect(summaryRequestOf({ ...person, channel: "C_HELP" }, { ...config, summaryChannelIds: ["C_HELP"] })).toBeNull();
    expect(summaryRequestOf({ user: "U_MEMBER", bot_id: "B1", channel: "C_SUM", text: "Hannes:compact" }, config)).toBeNull();
    expect(summaryRequestOf({ user: "U_MEMBER", subtype: "channel_join", channel: "C_SUM", text: "Hannes:compact" }, config)).toBeNull();
  });
});

describe("Berlin days", () => {
  test("a day is labelled by its Berlin calendar date, and a day is a whole calendar day", () => {
    // 23:30 UTC on 6 December is already 7 December in Berlin.
    expect(berlinDayOf(Date.parse("2026-12-06T23:30:00.000Z"))).toBe("2026-12-07");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(isRealDay("2026-02-29")).toBe(false);
    expect(isRealDay("2028-02-29")).toBe(true);
  });

  test("a normal day runs for 24 hours from Berlin midnight", () => {
    const window = dayWindow("2026-12-07");
    expect(window.oldestMs).toBe(Date.parse("2026-12-06T23:00:00.000Z"));
    expect(window.latestMs).toBe(Date.parse("2026-12-07T22:59:59.999Z"));
  });

  test("the spring clock change day is 23 hours, and the autumn one is 25 hours", () => {
    const spring = dayWindow("2026-03-29");
    const autumn = dayWindow("2026-10-25");
    expect((spring.latestMs + 1 - spring.oldestMs) / HOUR).toBe(23);
    expect((autumn.latestMs + 1 - autumn.oldestMs) / HOUR).toBe(25);
  });

  test("midnight is found on each clock change day, not by adding 24 hours", () => {
    expect(dayStartMs("2026-03-29")).toBe(Date.parse("2026-03-28T23:00:00.000Z"));
    expect(dayStartMs("2026-10-25")).toBe(Date.parse("2026-10-24T22:00:00.000Z"));
    expect(berlinDayOf(dayStartMs("2026-03-29"))).toBe("2026-03-29");
  });

  test("the daily run is at five past midnight in Berlin, and the next one is set after the last", () => {
    // 00:30 Berlin on 8 December: today's 00:05 has passed, so the next run is 9 December's.
    expect(nextDailyRunAt(Date.parse("2026-12-07T23:30:00.000Z"))).toBe(Date.parse("2026-12-08T23:05:00.000Z"));
    // 23:00 Berlin on 7 December: the run is 8 December's 00:05.
    expect(nextDailyRunAt(Date.parse("2026-12-07T22:00:00.000Z"))).toBe(Date.parse("2026-12-07T23:05:00.000Z"));
  });

  test("the daily run is correct across the spring clock change", () => {
    // 00:30 Berlin on 29 March (before the change): the run is 30 March's 00:05 at +02:00.
    expect(nextDailyRunAt(Date.parse("2026-03-28T23:30:00.000Z"))).toBe(Date.parse("2026-03-29T22:05:00.000Z"));
  });
});
