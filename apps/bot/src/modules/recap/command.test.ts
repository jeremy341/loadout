import { describe, expect, test } from "bun:test";
import { RECAP_DEFAULT_WINDOW, isRecapRequest, parseRecapWindow, recapRest, startOfTodayBerlin, windowName, windowStartMs } from "./command";

const config = { botName: "Hannes", helpChannelId: "C_HELP", recapChannelIds: ["C_RECAP"] };
const human = { channel: "C_RECAP", user: "U0000000AA", text: "hannes:recap 2h", ts: "1700.5" };
const at = (iso: string): number => Date.parse(iso);

describe("recap trigger", () => {
  test("a message starts with the bot name and recap, case blind, as whole words", () => {
    expect(recapRest("Hannes:recap", "Hannes")).toBe("");
    expect(recapRest("  HANNES:RECAP 30m ", "Hannes")).toBe("30m");
    expect(recapRest("Hannes:recapping", "Hannes")).toBeNull();
    expect(recapRest("hi Hannes:recap", "Hannes")).toBeNull();
  });

  test("it is a request only from a person, in a listed channel, and never in the help channel", () => {
    expect(isRecapRequest(human, config)).toBe(true);
    expect(isRecapRequest({ ...human, channel: "C_OTHER" }, config)).toBe(false);
    expect(isRecapRequest({ ...human, text: "hannes hi" }, config)).toBe(false);
    expect(isRecapRequest({ ...human, subtype: "message_changed" }, config)).toBe(false);
    expect(isRecapRequest({ ...human, bot_id: "B0000000001" }, config)).toBe(false);
    expect(isRecapRequest({ ...human, channel: "C_HELP" }, { ...config, recapChannelIds: ["C_HELP"] })).toBe(false);
  });
});

describe("recap timeframe", () => {
  test("no timeframe is the six hour default", () => {
    expect(parseRecapWindow("")).toEqual({ ok: true, window: RECAP_DEFAULT_WINDOW });
    expect(RECAP_DEFAULT_WINDOW).toEqual({ kind: "minutes", minutes: 360 });
  });

  test("minutes, hours and days are read, with a space allowed before the unit", () => {
    expect(parseRecapWindow("30m")).toEqual({ ok: true, window: { kind: "minutes", minutes: 30 } });
    expect(parseRecapWindow("2h")).toEqual({ ok: true, window: { kind: "minutes", minutes: 120 } });
    expect(parseRecapWindow("2 H")).toEqual({ ok: true, window: { kind: "minutes", minutes: 120 } });
    expect(parseRecapWindow("1d")).toEqual({ ok: true, window: { kind: "minutes", minutes: 1440 } });
    expect(parseRecapWindow("7d")).toEqual({ ok: true, window: { kind: "minutes", minutes: 10080 } });
  });

  test("today is read in any case", () => {
    expect(parseRecapWindow("today")).toEqual({ ok: true, window: { kind: "today" } });
    expect(parseRecapWindow("TODAY")).toEqual({ ok: true, window: { kind: "today" } });
  });

  test("bad input and out of range input are refused", () => {
    for (const bad of ["8d", "4m", "0h", "2.5h", "2h please", "soon", "-1h", "1000000h"]) {
      expect(parseRecapWindow(bad)).toEqual({ ok: false });
    }
  });

  test("the window starts at the timeframe, or at the start of today in Berlin", () => {
    const now = at("2026-12-07T10:00:00Z");
    expect(windowStartMs({ kind: "minutes", minutes: 120 }, now)).toBe(at("2026-12-07T08:00:00Z"));
    expect(windowStartMs({ kind: "today" }, now)).toBe(at("2026-12-06T23:00:00Z"));
  });

  test("names the window in plain words", () => {
    expect(windowName({ kind: "today" })).toBe("today");
    expect(windowName({ kind: "minutes", minutes: 1 })).toBe("the last minute");
    expect(windowName({ kind: "minutes", minutes: 30 })).toBe("the last 30 minutes");
    expect(windowName({ kind: "minutes", minutes: 120 })).toBe("the last 2 hours");
    expect(windowName({ kind: "minutes", minutes: 1440 })).toBe("the last day");
    expect(windowName({ kind: "minutes", minutes: 2880 })).toBe("the last 2 days");
  });
});

describe("start of today in Europe/Berlin", () => {
  test("is midnight in Berlin, which is still the previous day in UTC during winter", () => {
    expect(startOfTodayBerlin(at("2026-12-07T23:30:00Z"))).toBe(at("2026-12-07T23:00:00Z"));
    expect(startOfTodayBerlin(at("2026-12-07T08:00:00Z"))).toBe(at("2026-12-06T23:00:00Z"));
  });

  test("follows summer time when the clocks are on daylight saving", () => {
    expect(startOfTodayBerlin(at("2026-06-15T10:00:00Z"))).toBe(at("2026-06-14T22:00:00Z"));
  });
});
