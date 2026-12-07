import { describe, expect, test } from "bun:test";
import {
  dmLimitsOn,
  dmWindows,
  DM_DAILY,
  DM_GLOBAL_PER_MINUTE,
  DM_RECIPIENT_PER_MINUTE,
  isDirectMessageKind,
} from "./outbox";

describe("isDirectMessageKind", () => {
  test("every kind the bot sends as a DM is counted", () => {
    expect(isDirectMessageKind("notice:kudos")).toBe(true);
    expect(isDirectMessageKind("something-new")).toBe(true);
  });

  test("threads, retired rows and channel posts are not direct messages", () => {
    expect(isDirectMessageKind("ticket-reply:T1")).toBe(false);
    expect(isDirectMessageKind("announcement")).toBe(false);
    expect(isDirectMessageKind("channel-post:review-verdict")).toBe(false);
  });
});

describe("dmLimitsOn", () => {
  test("on only when the switch is exactly on", () => {
    expect(dmLimitsOn({})).toBe(false);
    expect(dmLimitsOn({ LOADOUT_BOT_DM_LIMITS: "ON" })).toBe(false);
    expect(dmLimitsOn({ LOADOUT_BOT_DM_LIMITS: "on" })).toBe(true);
  });
});

describe("dmWindows", () => {
  test("the spec's numbers: 5 a minute to one person, 60 a minute overall, 1000 a day", () => {
    expect([DM_RECIPIENT_PER_MINUTE, DM_GLOBAL_PER_MINUTE, DM_DAILY]).toEqual([5, 60, 1000]);
  });

  test("three windows in the order they are checked, the recipient window keyed by the person", () => {
    const windows = dmWindows("U12345678");
    expect(windows.map((window) => window.key)).toEqual(["outbox-dm:all:minute", "outbox-dm:to:U12345678:minute", "outbox-dm:all:day"]);
    expect(windows.map((window) => window.limit)).toEqual([60, 5, 1000]);
    expect(windows.map((window) => window.windowMs)).toEqual([60_000, 60_000, 86_400_000]);
  });

  test("two people never share a recipient window", () => {
    expect(dmWindows("U11111111")[1].key).not.toBe(dmWindows("U22222222")[1].key);
  });
});
