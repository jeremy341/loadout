// Tells the owners that a ship's fraud score came back in Telescreen's fraud range, as Pixl does: in the app and as a Slack DM.
// Telescreen's own note stays on the desk. Server only. Never throws; the FraudCheck row is the record either way.
import { db } from "../db";
import { tellMany } from "../notices";
import { ownerEmails } from "../session";

export async function tellOwnersLowScore(flag: { projectId: string; score: number; externalId: string }): Promise<void> {
  try {
    const emails = ownerEmails();
    if (emails.length === 0) return;
    const project = await db().project.findUnique({ where: { id: flag.projectId }, select: { seq: true, title: true, ownerId: true } });
    if (!project) return;
    // An owner is never told the score of their own ship.
    const owners = await db().person.findMany({ where: { email: { in: emails, mode: "insensitive" }, id: { not: project.ownerId } }, select: { id: true } });
    await tellMany(
      owners.map((owner) => owner.id),
      "moderation",
      {
        title: `Low fraud score on ship #${project.seq}`,
        body: `${project.title || "An untitled ship"} scored ${flag.score}/10. Read the fraud note on the review desk before anything is credited.`,
      },
      `low-fraud-score:${flag.externalId}`,
    );
  } catch {
    console.warn("fraud.low_score_notice_failed");
  }
}
