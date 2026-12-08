import { describe, expect, test } from "bun:test";
import { calculateEraPoints, ERA_POINTS_PER_APPROVED_HOUR, type ApprovedHourRecord, type EraWindow } from "./era-points";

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
