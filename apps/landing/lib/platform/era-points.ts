import { TRACKS, type Track } from "./progress";

// The public Era rule is one point for each approved hour (content/docs/eras.md).
export const ERA_POINTS_PER_APPROVED_HOUR = 1;

export type ApprovedHourRecord = {
  approvedAt: Date;
  approvedHours: number;
  personBanned: boolean;
  track?: string | null;
};

export type EraWindow = {
  start: Date;
  end?: Date;
  targetPoints: number;
};

export type EraPointCalculation = {
  totalPoints: number;
  trackBreakdown?: Partial<Record<Track, number>>;
  progress: { current: number; target: number; remaining: number; percent: number };
  readyToAdvance: boolean;
};

function isEraApprovalInWindow(approvedAt: Date, window: Pick<EraWindow, "start" | "end">): boolean {
  const approvedTime = approvedAt.getTime();
  const startTime = window.start.getTime();
  if (!Number.isFinite(approvedTime) || !Number.isFinite(startTime) || approvedTime < startTime) return false;
  if (!window.end) return true;
  const endTime = window.end.getTime();
  return Number.isFinite(endTime) && approvedTime < endTime;
}

export function eraPointsForApproval(record: ApprovedHourRecord, window: EraWindow): number {
  if (!isEraApprovalInWindow(record.approvedAt, window) || (!window.end && record.personBanned)) return 0;
  if (!Number.isFinite(record.approvedHours) || record.approvedHours <= 0) return 0;
  return record.approvedHours * ERA_POINTS_PER_APPROVED_HOUR;
}

function progressTowardTarget(points: number, targetPoints: number): EraPointCalculation["progress"] {
  const target = Number.isFinite(targetPoints) ? Math.max(0, targetPoints) : 0;
  const percent = target > 0 ? Math.min(100, Math.floor((points / target) * 100)) : 0;
  return { current: points, target, remaining: Math.max(0, target - points), percent };
}

export function calculateEraPoints(records: readonly ApprovedHourRecord[], window: EraWindow): EraPointCalculation {
  let totalPoints = 0;
  const trackBreakdown: Partial<Record<Track, number>> = {};

  for (const record of records) {
    const points = eraPointsForApproval(record, window);
    if (points === 0) continue;
    totalPoints += points;
    const track = TRACKS.find((candidate) => candidate === record.track);
    if (track) trackBreakdown[track] = (trackBreakdown[track] ?? 0) + points;
  }

  const progress = progressTowardTarget(totalPoints, window.targetPoints);
  return {
    totalPoints,
    trackBreakdown: Object.keys(trackBreakdown).length > 0 ? trackBreakdown : undefined,
    progress,
    readyToAdvance: progress.target > 0 && totalPoints >= progress.target,
  };
}
