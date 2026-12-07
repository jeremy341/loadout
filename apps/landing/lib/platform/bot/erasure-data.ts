// What the Slack bot holds about one person, keyed by Slack id: the memory facts, the memory consent and the style opt-out.
// Server only. Nothing calls these yet. The deletion job that runs an erasure is not built (see privacy.ts). That job must call
// deleteBotDataForPerson BEFORE it deletes the Person row, because the Slack id is read from that row. A person with no Slack id
// has nothing held here, so the call is a no-op for them.
//
// API:
//   deleteBotDataForSlackId(slackId) -> BotErasureCounts    one locked transaction over the three tables
//   deleteBotDataForPerson(personId) -> BotErasureCounts    reads Person.slackId first; zero counts when the person has none
import { db } from "../db";
import { personLock } from "./memory-data";

export type BotErasureCounts = { memoryFacts: number; memoryConsent: number; styleOptOut: number };

export async function deleteBotDataForSlackId(slackId: string): Promise<BotErasureCounts> {
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${personLock(slackId)}))`;
    const memoryFacts = await tx.botMemoryFact.deleteMany({ where: { slackId } });
    const memoryConsent = await tx.botMemoryConsent.deleteMany({ where: { slackId } });
    const styleOptOut = await tx.botStyleOptOut.deleteMany({ where: { slackId } });
    return { memoryFacts: memoryFacts.count, memoryConsent: memoryConsent.count, styleOptOut: styleOptOut.count };
  });
}

export async function deleteBotDataForPerson(personId: string): Promise<BotErasureCounts> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { slackId: true } });
  if (!person?.slackId) return { memoryFacts: 0, memoryConsent: 0, styleOptOut: 0 };
  return deleteBotDataForSlackId(person.slackId);
}
