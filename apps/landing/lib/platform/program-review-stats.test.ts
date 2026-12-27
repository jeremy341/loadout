import { describe, expect, test } from "bun:test";
import { buckets, capToHeld, histogram, median, OTHER_TRACKS, outcomeOf, trackGroups, waits, type VerdictRow, aiCutMinutes } from "./program-review-stats";

const NOW = new Date("2040-06-15T12:00:00Z");
const at = (iso: string) => new Date(iso);
const verdict = (verdict: string | null, when: string, action = "review.verdict"): VerdictRow => ({ projectId: "p", actorId: "r", action, verdict, reasonCode: null, at: at(when) });

describe("program review stats sums", () => {
  test("days for a short window, weeks ending today for a long one", () => {
    const week = buckets(NOW, 7);
    expect(week.list).toHaveLength(7);
    expect(week.of(at("2040-06-15T23:00:00Z"))).toBe(6);
    expect(week.of(at("2040-06-09T00:00:00Z"))).toBe(0);
    expect(week.of(at("2040-06-08T23:59:59Z"))).toBe(-1);

    const quarter = buckets(NOW, 90);
    expect(quarter.list).toHaveLength(13);
    expect(quarter.list.at(-1)).toEqual({ from: "2040-06-09", to: "2040-06-15" });
    // 90 days are twelve whole weeks and a short one of six days.
    expect(quarter.list[0]).toEqual({ from: "2040-03-18", to: "2040-03-23" });
    expect(quarter.of(at("2040-03-18T00:00:00Z"))).toBe(0);
    expect(quarter.of(at("2040-03-24T00:00:00Z"))).toBe(1);
    expect(quarter.of(at("2040-06-09T00:00:00Z"))).toBe(12);
  });

  test("ranges and medians", () => {
    expect(histogram([0, 4.9, 5, 100], [5, 10], ["a", "b", "c"]).map((row) => row.count)).toEqual([2, 1, 1]);
    expect(median([])).toBeNull();
    expect(median([4, 1])).toBe(2.5);
  });

  test("outcomes are final verdicts only", () => {
    expect(outcomeOf({ action: "review.verdict", verdict: "approved" })).toBe("approved");
    expect(outcomeOf({ action: "review.verdict", verdict: "needs_changes" })).toBe("needsChanges");
    expect(outcomeOf({ action: "review.ban", verdict: "banned" })).toBe("banned");
    for (const other of ["first_pass_approved", "first_pass_banned", "ban_overturned"]) expect(outcomeOf({ action: "review.verdict", verdict: other })).toBeNull();
  });

  test("waits run from the latest ship to its first verdict and its first final one", () => {
    const rows = [verdict("approved", "2040-06-03T00:00:00Z"), verdict("first_pass_approved", "2040-06-02T00:00:00Z"), verdict("needs_changes", "2040-05-01T00:00:00Z")];
    expect(waits([{ id: "p", submittedAt: at("2040-06-01T00:00:00Z") }, { id: "q", submittedAt: at("2040-06-01T00:00:00Z") }], rows)).toEqual({ first: [24], final: [48] });
  });

  test("approvals count no more than the project still holds, newest first", () => {
    const rows = [
      { projectId: "a", at: at("2040-06-01T00:00:00Z"), minutes: 120 },
      { projectId: "a", at: at("2040-06-10T00:00:00Z"), minutes: 60 },
      { projectId: "gone", at: at("2040-06-10T00:00:00Z"), minutes: 60 },
    ];
    expect(capToHeld(rows, new Map([["a", 90], ["gone", 0]])).map((row) => row.minutes)).toEqual([60, 30]);
  });

  test("small tracks cannot be read or worked out", () => {
    const people = (track: string, ...ids: string[]) => ids.map((ownerId) => ({ track, ownerId }));
    expect(trackGroups(people("Tools", "a", "b"))).toEqual([]);
    expect(trackGroups([...people("Tools", "a", "b", "c"), ...people("Systems", "d", "e", "f")])).toEqual([
      { name: "Tools", tracks: ["Tools"] },
      { name: "Systems", tracks: ["Systems"] },
    ]);
    // One builder alone in Compute takes the smallest other track in with it.
    expect(trackGroups([...people("Tools", "a", "b", "c", "d"), ...people("Systems", "e", "f", "g"), ...people("Compute", "h")])).toEqual([
      { name: "Tools", tracks: ["Tools"] },
      { name: OTHER_TRACKS, tracks: ["Compute", "Systems"] },
    ]);
  });
});

describe("the AI cut", () => {
  test("is two thirds of the AI time, never more than the ship lost", () => {
    expect(aiCutMinutes([{ claimed: 600, total: 400, ai: 300 }, { claimed: 600, total: 600, ai: 300 }, { claimed: 600, total: 540, ai: 300 }, { claimed: 600, total: 400, ai: null }])).toBe(260);
  });
});
