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

// ---- Nothing carries over between Eras ----
// A project's approvedMinutes is cumulative over every approval, and a re-approval moves its approval time into the current Era.
// So each final approval records a base: the approved minutes the project already had when it was first approved in the current
// Era. The Era then counts approvedMinutes less that base. A second approval in the same Era keeps the base, so both count. A later
// correction or erasure that lowers the total is reflected, never below zero.

export function eraBaseForApproval(input: { eraStart: Date | null; storedFor: Date | null; storedMinutes: number; priorApprovedMinutes: number }): { eraBaseStartedAt: Date | null; eraBaseMinutes: number } {
  const kept = { eraBaseStartedAt: input.storedFor, eraBaseMinutes: input.storedMinutes };
  if (!input.eraStart) return kept;
  if (input.storedFor && input.storedFor.getTime() === input.eraStart.getTime()) return kept;
  const prior = Number.isFinite(input.priorApprovedMinutes) ? Math.max(0, Math.floor(input.priorApprovedMinutes)) : 0;
  return { eraBaseStartedAt: input.eraStart, eraBaseMinutes: prior };
}

// The minutes a project adds to the Era that started at eraStart. A base recorded for another Era, or none (an approval made while
// no Era was configured, or before bases were recorded), cannot be split, so the whole total counts, as it did before.
export function eraMinutesFor(project: { approvedMinutes: number; eraBaseStartedAt: Date | null; eraBaseMinutes: number }, eraStart: Date): number {
  const total = Number.isFinite(project.approvedMinutes) ? Math.max(0, project.approvedMinutes) : 0;
  if (!project.eraBaseStartedAt || project.eraBaseStartedAt.getTime() !== eraStart.getTime()) return total;
  return Math.max(0, total - Math.max(0, project.eraBaseMinutes));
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
