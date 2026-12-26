import { describe, expect, test } from "bun:test";
import { newTrackedMinutes, trackedStart } from "./tracked-time";

const of = (entries: [string, number][]) => new Map(entries);

describe("Hackatime time added to a claim", () => {
  test("software claims all tracked time, whatever the journals say", () => {
    expect(newTrackedMinutes({ hardware: false, seconds: of([["a", 36_000]]), paidMinutes: of([]), journalMinutes: of([["a", 120]]) })).toEqual(of([["a", 600]]));
  });
  test("an update claims only what was not counted before", () => {
    expect(newTrackedMinutes({ hardware: false, seconds: of([["a", 36_000], ["b", 3_600]]), paidMinutes: of([["a", 420], ["b", 90]]), journalMinutes: of([]) })).toEqual(of([["a", 180]]));
  });
  test("hardware adds only tracked time beyond the journals", () => {
    expect(newTrackedMinutes({ hardware: true, seconds: of([["a", 36_000]]), paidMinutes: of([]), journalMinutes: of([["a", 480]]) })).toEqual(of([["a", 120]]));
  });
  test("the start date is read only when it is a date", () => {
    expect(trackedStart({ LOADOUT_HACKATIME_START: "2027-01-15" })?.toISOString()).toBe("2027-01-15T00:00:00.000Z");
    expect(trackedStart({ LOADOUT_HACKATIME_START: "soon" })).toBeNull();
    expect(trackedStart({})).toBeNull();
  });
});
