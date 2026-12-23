// What the review desk sends about a ship, through the site's two notification channels: the in-app list (notifications-data.ts
// notify) and a Slack DM queued for the bot (bot/outbox-data.ts enqueueNotificationDm). Both honour the person's switch for the
// kind and skip a banned person. Nothing here ever throws: a notification that could not be written never fails a review or a submit.
//
// API:
//   notifyVerdict({ ship, verdict, note, reviewer, decidedAt }) -> Promise<void>
//       tells the builder a ship was approved for good or needs changes. reviewer is their name only when they ticked
//       "Show my name to the builder", otherwise null and the message says "The review team". Accepted collaborators hear it too.
//   notifyResubmitted(projectId) -> Promise<void>
//       tells the reviewer who last asked for changes that the builder shipped again, if they ticked "tell me" on that verdict.
//       The choice is read from the verdict's audit row (after.notifyOnResubmit).
import { db } from "./db";
import { collaboratorIdsOf, tell, tellMany } from "./notices";
import { BODY_MAX, clipText } from "./notifications";

const TITLE_NAME_MAX = 60;

export async function notifyVerdict(input: {
  ship: { id: string; title: string; ownerId: string };
  verdict: "approved" | "needs_changes";
  note: string;
  reviewer: string | null;
  decidedAt: Date;
}): Promise<void> {
  try {
    const who = input.reviewer ? clipText(input.reviewer, 40) : "The review team";
    const name = clipText(input.ship.title, TITLE_NAME_MAX);
    const approved = input.verdict === "approved";
    await tellMany(
      [input.ship.ownerId, ...(await collaboratorIdsOf(input.ship.id))],
      approved ? "ship-approved" : "ship-needs-changes",
      {
        title: approved ? `${who} approved ${name}` : `${who} asked for changes on ${name}`,
        body: clipText(input.note, BODY_MAX),
        href: `/dashboard/projects/${input.ship.id}`,
      },
      `${input.ship.id}:${input.decidedAt.getTime()}`,
    );
  } catch {
    console.warn("review.notification_failed", input.verdict);
  }
}

export async function notifyResubmitted(projectId: string): Promise<void> {
  try {
    const last = await db().auditEvent.findFirst({
      where: { action: "review.verdict", targetType: "project", targetId: projectId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, actorId: true, after: true },
    });
    const after = (last?.after ?? null) as { verdict?: unknown; notifyOnResubmit?: unknown } | null;
    if (!last?.actorId || after?.verdict !== "needs_changes" || after.notifyOnResubmit !== true) return;
    const project = await db().project.findUnique({ where: { id: projectId }, select: { title: true, seq: true } });
    if (!project) return;
    await tell(
      last.actorId,
      "review-reshipped",
      {
        title: `${clipText(project.title, TITLE_NAME_MAX)} was shipped again`,
        body: `You asked for changes and to hear when it came back. It is ship #${project.seq} on the review desk.`,
        href: null,
      },
      last.id,
    );
  } catch {
    console.warn("review.notification_failed", "review-reshipped");
  }
}
