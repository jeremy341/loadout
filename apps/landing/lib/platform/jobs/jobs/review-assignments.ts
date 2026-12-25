// The reviewer who asked for changes keeps the ship for 72 hours after the builder ships again (review-rules.ts assignmentWindow).
// Pixl's hourly cron reminds them a day in and, once the time is up, hands the ship back to the shared queue and says so. This job does
// the same. Access never depends on it: an overdue ship is already open to everyone.
//
// Off unless LOADOUT_REVIEW_ASSIGNMENT_REMINDERS is exactly "on". Each write is guarded on the assignee and the ship time it read, so
// a verdict or a re-ship that lands in between is never undone, and a second run sends nothing twice.
//
// API:
//   runReviewAssignments(now, env?) -> { status: "off" } | { checked, reminded, released }
import { LIVE_PROJECT } from "../../project-shelf";
import { recordAudit } from "../../audit";
import { db } from "../../db";
import { tell } from "../../notices";
import { clipText } from "../../notifications";
import { ASSIGNMENT_WINDOW_HOURS, assignmentReminderDue, assignmentWindow } from "../../review-rules";

// The audit row needs an actor; the job is nobody's session.
const JOB_ACTOR = "job:review-assignments";

type Ship = { id: string; seq: number; title: string; assignedTo: string; reshippedAt: Date; assignmentRemindedAt: Date | null };

const guard = (ship: Ship) => ({ id: ship.id, status: "submitted", assignedTo: ship.assignedTo, reshippedAt: ship.reshippedAt });

async function release(ship: Ship): Promise<boolean> {
  const released = await db().$transaction(async (tx) => {
    const moved = await tx.project.updateMany({ where: guard(ship), data: { assignedTo: null, assignmentRemindedAt: null } });
    if (moved.count !== 1) return false;
    await recordAudit(tx, {
      actorId: JOB_ACTOR,
      action: "review.assignment_released",
      targetType: "project",
      targetId: ship.id,
      reason: `Not reviewed within ${ASSIGNMENT_WINDOW_HOURS} hours of the re-ship.`,
      before: { assignedTo: ship.assignedTo },
      after: { assignedTo: null },
    });
    return true;
  });
  if (released) {
    await tell(ship.assignedTo, "review-assignment", {
      title: `${clipText(ship.title, 60)} went back to the queue`,
      body: `It waited ${ASSIGNMENT_WINDOW_HOURS} hours for you. You can still review it: it is ship #${ship.seq} on the review desk.`,
    }, `released:${ship.id}:${ship.reshippedAt.getTime()}`);
  }
  return released;
}

async function remind(ship: Ship, now: Date): Promise<boolean> {
  const marked = await db().project.updateMany({
    where: { ...guard(ship), assignmentRemindedAt: ship.assignmentRemindedAt },
    data: { assignmentRemindedAt: now },
  });
  if (marked.count !== 1) return false;
  const deadline = assignmentWindow({ reshippedAt: ship.reshippedAt, now }).deadline as Date;
  await tell(ship.assignedTo, "review-assignment", {
    title: `${clipText(ship.title, 60)} is waiting for you`,
    body: `You asked for changes and it was shipped again. Review ship #${ship.seq} by ${deadline.toISOString().slice(0, 16).replace("T", " ")} UTC, after that it goes back to the queue.`,
  }, `reminder:${ship.id}:${ship.reshippedAt.getTime()}`);
  return true;
}

export async function runReviewAssignments(now: Date, env: Record<string, string | undefined> = process.env) {
  if (env.LOADOUT_REVIEW_ASSIGNMENT_REMINDERS !== "on") return { status: "off" };
  // A held ship waits for its hold, not for its reviewer.
  const rows = await db().project.findMany({
    where: { status: "submitted", heldAt: null, assignedTo: { not: null }, reshippedAt: { not: null }, ...LIVE_PROJECT },
    select: { id: true, seq: true, title: true, assignedTo: true, reshippedAt: true, assignmentRemindedAt: true },
  });
  let reminded = 0;
  let released = 0;
  for (const ship of rows as Ship[]) {
    if (assignmentWindow({ reshippedAt: ship.reshippedAt, now }).backToQueue) {
      if (await release(ship)) released += 1;
    } else if (assignmentReminderDue({ reshippedAt: ship.reshippedAt, reminderSentAt: ship.assignmentRemindedAt, now })) {
      if (await remind(ship, now)) reminded += 1;
    }
  }
  return { checked: rows.length, reminded, released };
}
