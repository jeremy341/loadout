import { describe, expect, test } from "bun:test";
import { calculateEraPoints, ERA_POINTS_PER_APPROVED_HOUR, eraBaseForApproval, eraMinutesFor, type ApprovedHourRecord, type EraWindow } from "./era-points";

const start = new Date("2026-12-01T00:00:00.000Z");
const baseWindow: EraWindow = { start, targetPoints: 4 };
const record = (approvedAt: string, approvedHours: number, personBanned = false, track: string | null = "Tools"): ApprovedHourRecord => ({
  approvedAt: new Date(approvedAt),
  approvedHours,
  personBanned,
  track,
});

describe("Era points", () => {
  test("one approved hour is one point", () => {
    expect(ERA_POINTS_PER_APPROVED_HOUR).toBe(1);
    expect(calculateEraPoints([record("2026-12-01T00:00:00.000Z", 1)], baseWindow)).toEqual({
      totalPoints: 1,
      trackBreakdown: { Tools: 1 },
      progress: { current: 1, target: 4, remaining: 3, percent: 25 },
      readyToAdvance: false,
    });
  });

  test("zero approvals produce zero points and no track breakdown", () => {
    expect(calculateEraPoints([], baseWindow)).toEqual({
      totalPoints: 0,
      trackBreakdown: undefined,
      progress: { current: 0, target: 4, remaining: 4, percent: 0 },
      readyToAdvance: false,
    });
  });

  test("many approvals sum across tracks", () => {
    const approvals = [
      record("2026-12-02T00:00:00.000Z", 2),
      record("2026-12-03T00:00:00.000Z", 1.5, false, "Hardware"),
      record("2026-12-04T00:00:00.000Z", 0.5, false, "Systems"),
    ];

    expect(calculateEraPoints(approvals, baseWindow)).toMatchObject({
      totalPoints: 4,
      trackBreakdown: { Tools: 2, Hardware: 1.5, Systems: 0.5 },
      readyToAdvance: true,
    });
  });

  test("approval time is inside the start-inclusive, end-exclusive Era window", () => {
    const window: EraWindow = {
      start,
      end: new Date("2026-12-05T00:00:00.000Z"),
      targetPoints: 10,
    };
    const approvals = [
      record("2026-11-30T23:59:59.999Z", 10),
      record("2026-12-01T00:00:00.000Z", 2),
      record("2026-12-04T23:59:59.999Z", 3),
      record("2026-12-05T00:00:00.000Z", 5),
      record("2026-12-06T00:00:00.000Z", 7),
    ];

    expect(calculateEraPoints(approvals, window).totalPoints).toBe(5);
  });

  test("banned people leave the current Era but remain in a closed Era total", () => {
    const approvals = [
      record("2026-12-02T00:00:00.000Z", 2),
      record("2026-12-03T00:00:00.000Z", 3, true),
    ];

    expect(calculateEraPoints(approvals, baseWindow).totalPoints).toBe(2);
    expect(calculateEraPoints(approvals, { ...baseWindow, end: new Date("2026-12-04T00:00:00.000Z") }).totalPoints).toBe(5);
  });

  test("a reached target sets ready to advance without implying an automatic transition", () => {
    const result = calculateEraPoints([record("2026-12-02T00:00:00.000Z", 4)], baseWindow);

    expect(result.progress).toEqual({ current: 4, target: 4, remaining: 0, percent: 100 });
    expect(result.readyToAdvance).toBe(true);
  });

  test("a new Era starts at zero and does not carry an earlier approval forward", () => {
    const approvals = [record("2026-12-02T00:00:00.000Z", 3)];
    const first = calculateEraPoints(approvals, { start, end: new Date("2026-12-03T00:00:00.000Z"), targetPoints: 4 });
    const next = calculateEraPoints(approvals, { start: new Date("2026-12-03T00:00:00.000Z"), targetPoints: 4 });

    expect(first.totalPoints).toBe(3);
    expect(next.totalPoints).toBe(0);
  });

  test("invalid or negative hours contribute nothing", () => {
    const approvals = [
      record("2026-12-02T00:00:00.000Z", Number.NaN),
      record("2026-12-03T00:00:00.000Z", -2),
    ];

    expect(calculateEraPoints(approvals, baseWindow).totalPoints).toBe(0);
  });
});

describe("Era base: only minutes approved in the current Era count (nothing carries over)", () => {
  const era1 = new Date("2026-11-01T00:00:00.000Z");
  const era2 = new Date("2026-12-01T00:00:00.000Z");

  test("a first approval in an Era starts from the minutes approved before it", () => {
    expect(eraBaseForApproval({ eraStart: era1, storedFor: null, storedMinutes: 0, priorApprovedMinutes: 0 })).toEqual({ eraBaseStartedAt: era1, eraBaseMinutes: 0 });
    // Re-approved in a new Era: the 120 minutes approved in Era 1 are the base, so they do not count again.
    expect(eraBaseForApproval({ eraStart: era2, storedFor: era1, storedMinutes: 0, priorApprovedMinutes: 120 })).toEqual({ eraBaseStartedAt: era2, eraBaseMinutes: 120 });
  });

  test("a second approval in the same Era keeps the Era's base, so both approvals count", () => {
    expect(eraBaseForApproval({ eraStart: era2, storedFor: new Date(era2), storedMinutes: 120, priorApprovedMinutes: 300 })).toEqual({ eraBaseStartedAt: era2, eraBaseMinutes: 120 });
  });

  test("with no Era configured the stored base is left alone", () => {
    expect(eraBaseForApproval({ eraStart: null, storedFor: era1, storedMinutes: 60, priorApprovedMinutes: 300 })).toEqual({ eraBaseStartedAt: era1, eraBaseMinutes: 60 });
  });

  test("the Era's minutes are the approved total less the base, never below zero", () => {
    expect(eraMinutesFor({ approvedMinutes: 180, eraBaseStartedAt: era2, eraBaseMinutes: 120 }, era2)).toBe(60);
    // A correction or an erasure lowered the total below the base: nothing is counted, never a negative.
    expect(eraMinutesFor({ approvedMinutes: 100, eraBaseStartedAt: era2, eraBaseMinutes: 120 }, era2)).toBe(0);
    // A base recorded for another Era, or none (an approval made while no Era was configured): the whole total counts, as before.
    expect(eraMinutesFor({ approvedMinutes: 180, eraBaseStartedAt: era1, eraBaseMinutes: 120 }, era2)).toBe(180);
    expect(eraMinutesFor({ approvedMinutes: 180, eraBaseStartedAt: null, eraBaseMinutes: 0 }, era2)).toBe(180);
  });
});
