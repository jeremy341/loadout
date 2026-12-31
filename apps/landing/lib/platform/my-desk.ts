// What the reviewer's My desk page reads: the viewer's own ships and pay, the oldest ship waiting in each queue they can open, and
// the team's median wait. Real rows only (no sample ships), and nothing about another reviewer. Server only; the page gates it.
import { db } from "./db";
import { oreOf } from "./staff-pay";
import { LIVE_PROJECT } from "./project-shelf";
import { median, waits, type VerdictRow } from "./program-review-stats";
import { kindOfTrack, type DeskKind } from "./review-decisions";
import { assignmentWindow, claimState } from "./review-rules";

export const WAIT_DAYS = 30;
// A median of fewer ships than this says more about one ship than about the team.
export const MIN_SHIPS = 3;
const DAY_MS = 86_400_000;
// The statuses a ship is in while it waits for or has a first pass.
const FIRST_PASS = ["submitted", "in-review"];
const WAITING = [...FIRST_PASS, "second-pass", "fraud-review"];

export type DeskViewer = { personId: string; isOwner: boolean; canSecondPass: boolean; reviewQueues: DeskKind | "both" };
export type DeskShip = { seq: number; title: string; since: Date | null };
export type ResubmittedShip = DeskShip & { heldForYouUntil: Date | null };
export type MineShip = DeskShip & { claimed: boolean; held: boolean };
export type OldestShip = DeskShip & { queue: DeskKind | "spot" };
export type MyDesk = {
  mine: MineShip[];
  resubmitted: ResubmittedShip[];
  oldest: OldestShip[];
  pay: { pendingOre: number; paidOre: number };
  medianWaitHours: number | null;
};

export const kindsFor = (queues: DeskViewer["reviewQueues"]): DeskKind[] => (queues === "both" ? ["software", "hardware"] : [queues]);

// The queue's own rule (reviewer-dash/lib/queueWait.ts): an update waits from its own ship, everything else from the first one.
export function waitingSince(ship: { isUpdate: boolean; submittedAt: Date | null; firstShippedAt: Date | null }): Date | null {
  return ship.isUpdate ? (ship.submittedAt ?? ship.firstShippedAt) : (ship.firstShippedAt ?? ship.submittedAt);
}

const oldestFirst = <T extends DeskShip>(rows: T[]): T[] => rows.sort((a, b) => (a.since?.getTime() ?? 0) - (b.since?.getTime() ?? 0));

const SHIP = {
  id: true, seq: true, title: true, track: true, status: true, ownerId: true, isUpdate: true, submittedAt: true, firstShippedAt: true, revertedAt: true,
  claimedBy: true, claimedAt: true, claimHeartbeatAt: true, heldAt: true, heldBy: true, assignedTo: true, reshippedAt: true,
  firstPassBy: true, proposedBanBy: true,
  collaborators: { where: { status: { in: ["invited", "accepted"] } }, select: { personId: true } },
};

export async function loadMyDesk(viewer: DeskViewer, now: Date = new Date()): Promise<MyDesk> {
  const me = viewer.personId;
  const kinds = kindsFor(viewer.reviewQueues);
  const since = new Date(now.getTime() - WAIT_DAYS * DAY_MS);

  const [ships, sentBack, pay, recent] = await Promise.all([
    db().project.findMany({ where: { status: { in: WAITING }, ...LIVE_PROJECT }, select: SHIP }),
    db().auditEvent.findMany({ where: { actorId: me, action: "review.verdict", targetType: "project" }, select: { targetId: true, after: true, createdAt: true } }),
    db().reviewPayout.groupBy({ by: ["status"], where: { reviewerId: me, status: { in: ["pending", "paid"] } }, _sum: { amountTenths: true } }),
    db().project.findMany({ where: { submittedAt: { gte: since, lte: now } }, select: { id: true, track: true, submittedAt: true } }),
  ]);

  // Only ships of a queue the viewer can open, and never one they are on.
  const open = ships.filter((ship) => kinds.includes(kindOfTrack(ship.track)) && ship.ownerId !== me && !ship.collaborators.some((row) => row.personId === me));
  const claimOf = (ship: (typeof open)[number]) => claimState({ reviewerId: ship.claimedBy, claimedAt: ship.claimedAt, lastHeartbeatAt: ship.claimHeartbeatAt, now, viewerId: me });
  const shipOf = (ship: (typeof open)[number]): DeskShip => ({ seq: ship.seq, title: ship.title, since: waitingSince(ship) });

  const mine = open.flatMap((ship): MineShip[] => {
    const claim = claimOf(ship);
    const claimed = claim.state === "active" && claim.holder === me;
    const held = ship.heldAt !== null && ship.heldBy === me;
    return claimed || held ? [{ ...shipOf(ship), claimed, held }] : [];
  });

  // When I last asked each ship for changes.
  const asked = new Map<string, Date>();
  for (const row of sentBack) {
    if ((row.after as Record<string, unknown> | null)?.verdict !== "needs_changes") continue;
    if ((asked.get(row.targetId) ?? new Date(0)) < row.createdAt) asked.set(row.targetId, row.createdAt);
  }
  const resubmitted = open.flatMap((ship): ResubmittedShip[] => {
    const at = asked.get(ship.id);
    if (!at || !FIRST_PASS.includes(ship.status) || !ship.submittedAt || ship.submittedAt <= at) return [];
    const window = assignmentWindow({ reshippedAt: ship.reshippedAt, now });
    const reserved = ship.assignedTo === me && !window.backToQueue;
    return [{ seq: ship.seq, title: ship.title, since: ship.submittedAt, heldForYouUntil: reserved ? window.deadline : null }];
  });

  // The oldest ship the viewer could start on now, per queue.
  const free = open.filter((ship) => ship.heldAt === null && !claimOf(ship).blocksViewer);
  const firstPass = free.filter((ship) => {
    if (ship.status !== "submitted") return false;
    const reserved = ship.assignedTo !== null && ship.assignedTo !== me && !viewer.isOwner && !assignmentWindow({ reshippedAt: ship.reshippedAt, now }).backToQueue;
    return !reserved;
  });
  const queues: { queue: OldestShip["queue"]; rows: DeskShip[] }[] = kinds.map((kind) => ({ queue: kind, rows: firstPass.filter((ship) => kindOfTrack(ship.track) === kind).map(shipOf) }));
  if (viewer.canSecondPass) {
    // Ban proposals are an owner's to decide and have their own tab; one's own first pass is finished by someone else.
    queues.push({ queue: "spot", rows: free.filter((ship) => ship.status === "second-pass" && ship.proposedBanBy === null && (viewer.isOwner || ship.firstPassBy !== me)).map(shipOf) });
  }
  const oldest = queues.flatMap(({ queue, rows }) => (rows.length > 0 ? [{ ...oldestFirst(rows)[0]!, queue }] : []));

  const sum = (status: string) => pay.find((row) => row.status === status)?._sum.amountTenths ?? 0;

  return {
    mine: oldestFirst(mine),
    resubmitted: oldestFirst(resubmitted),
    oldest,
    pay: { pendingOre: oreOf(sum("pending")), paidOre: oreOf(sum("paid")) },
    medianWaitHours: await teamMedianWait(recent.filter((ship) => kinds.includes(kindOfTrack(ship.track))), since),
  };
}

async function teamMedianWait(ships: { id: string; submittedAt: Date | null }[], since: Date): Promise<number | null> {
  const sent = ships.flatMap((ship) => (ship.submittedAt ? [{ id: ship.id, submittedAt: ship.submittedAt }] : []));
  if (sent.length === 0) return null;
  const rows = await db().auditEvent.findMany({
    where: { targetType: "project", action: { in: ["review.verdict", "review.ban"] }, targetId: { in: sent.map((ship) => ship.id) }, createdAt: { gte: since } },
    select: { targetId: true, actorId: true, action: true, after: true, createdAt: true },
  });
  const verdicts: VerdictRow[] = rows.map((row) => ({ projectId: row.targetId, actorId: row.actorId, action: row.action, verdict: String((row.after as Record<string, unknown> | null)?.verdict ?? ""), reasonCode: null, at: row.createdAt }));
  const first = waits(sent, verdicts).first;
  return first.length >= MIN_SHIPS ? median(first) : null;
}
