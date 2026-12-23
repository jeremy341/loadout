// Tickets are the Slack bot's rows, which name people by Slack id. A staff member with a linked Slack id is recorded under it, so a
// reply mentions them in the thread and their resolves count with the ones made from Slack. Anyone else keeps their session id.
import { databaseConfigured, db } from "@/lib/platform/db";

export async function ticketActorId(session: { personId: string; slackId: string }): Promise<string> {
  if (!databaseConfigured()) return session.slackId;
  const person = await db().person.findUnique({ where: { id: session.personId }, select: { slackId: true } });
  return person?.slackId || session.slackId;
}
