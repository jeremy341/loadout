// Server reader for the configured current Era. CommunityGoal has no Era start or current name, so the complete live definition
// is supplied by environment configuration until a persisted current-Era record exists.
import { LIVE_PROJECT } from "./project-shelf";
import { calculateEraPoints, eraMinutesFor, eraPointsForApproval, type ApprovedHourRecord, type EraPointCalculation, type EraWindow } from "./era-points";
import { db } from "./db";

type EraEnvironment = Readonly<Record<string, string | undefined>>;

type EraConfiguration = {
  name: string;
  startedAt: Date;
  targetPoints: number;
  targetIsProvisional: true;
};

type EraContribution = { id: string; title: string; handle: string | null; points: number };

type CurrentEraPoints = {
  era: EraConfiguration;
  calculation: EraPointCalculation;
  yours: number;
  latest: EraContribution[];
};

function parseIsoDate(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

function parseTarget(value: string | undefined): number | null {
  const target = Number(value);
  return Number.isSafeInteger(target) && target > 0 ? target : null;
}

export function eraConfigFromEnvironment(env: EraEnvironment = process.env): EraConfiguration | null {
  const name = env.LOADOUT_ERA_NAME?.trim();
  const startedAt = parseIsoDate(env.LOADOUT_ERA_STARTED_AT);
  const targetPoints = parseTarget(env.LOADOUT_ERA_TARGET_POINTS);
  if (!name || !startedAt || targetPoints === null) return null;
  return { name, startedAt, targetPoints, targetIsProvisional: true };
}

type ApprovalRow = {
  id: string;
  ownerId: string;
  title: string;
  track: string | null;
  approvedMinutes: number;
  eraBaseMinutes?: number;
  eraBaseStartedAt?: Date | null;
  statusChangedAt: Date | null;
  status: string;
  owner: { handle: string | null; bannedAt: Date | null; blocksSent?: unknown[]; blocksGot?: unknown[] };
};

type CurrentApproval = {
  id: string;
  ownerId: string;
  title: string;
  handle: string | null;
  // Blocked either way between the viewer and the owner: kept in the totals, left out of the feed.
  blocked: boolean;
  // Approved now, not working on an update: only these are shown in the feed.
  shown: boolean;
  record: ApprovedHourRecord;
};

// Only the minutes approved in this Era count (eraMinutesFor): a project re-approved here does not bring an earlier Era's minutes.
function approvalFromRow(row: ApprovalRow, eraStart: Date): CurrentApproval | null {
  if (!row.statusChangedAt) return null;
  return {
    id: row.id,
    ownerId: row.ownerId,
    title: row.title,
    handle: row.owner.handle,
    blocked: Boolean(row.owner.blocksSent?.length || row.owner.blocksGot?.length),
    shown: row.status === "approved",
    record: {
      approvedAt: row.statusChangedAt,
      approvedHours: eraMinutesFor({ approvedMinutes: row.approvedMinutes, eraBaseStartedAt: row.eraBaseStartedAt ?? null, eraBaseMinutes: row.eraBaseMinutes ?? 0 }, eraStart) / 60,
      personBanned: row.owner.bannedAt !== null,
      track: row.track,
    },
  };
}

export async function readCurrentEraPoints(
  viewerId: string | null = null,
  env: EraEnvironment = process.env,
): Promise<CurrentEraPoints | null> {
  const era = eraConfigFromEnvironment(env);
  if (!era) return null;

  const window: EraWindow = { start: era.startedAt, targetPoints: era.targetPoints };
  const rows = await db().project.findMany({
    where: {
      approvedMinutes: { gt: 0 },
      ...LIVE_PROJECT,
      // A project approved in this Era keeps its points while its next update is worked on and reviewed (eraBaseStartedAt says
      // which Era it was last approved in; unship and send back to review clear it).
      OR: [
        { status: "approved", statusChangedAt: { gte: era.startedAt } },
        { status: { notIn: ["approved", "banned"] }, eraBaseStartedAt: era.startedAt },
      ],
    },
    orderBy: [{ statusChangedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    select: {
      id: true,
      ownerId: true,
      title: true,
      track: true,
      approvedMinutes: true,
      eraBaseMinutes: true,
      eraBaseStartedAt: true,
      statusChangedAt: true,
      status: true,
      owner: {
        select: {
          handle: true,
          bannedAt: true,
          blocksSent: { where: { blockedId: viewerId ?? "" }, select: { blockedId: true } },
          blocksGot: { where: { blockerId: viewerId ?? "" }, select: { blockerId: true } },
        },
      },
    },
  });
  const approvals = (rows as ApprovalRow[]).flatMap((row) => {
    const approval = approvalFromRow(row, era.startedAt);
    return approval ? [approval] : [];
  });
  const calculation = calculateEraPoints(approvals.map((approval) => approval.record), window);
  const yours = viewerId
    ? calculateEraPoints(approvals.filter((approval) => approval.ownerId === viewerId).map((approval) => approval.record), window).totalPoints
    : 0;
  const latest = approvals
    .filter((approval) => approval.shown && !approval.blocked && eraPointsForApproval(approval.record, window) > 0)
    .slice(0, 3)
    .map((approval) => ({
      id: approval.id,
      title: approval.title,
      handle: approval.handle,
      points: eraPointsForApproval(approval.record, window),
    }));

  return { era, calculation, yours, latest };
}
