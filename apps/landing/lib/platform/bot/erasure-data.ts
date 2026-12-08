// Deletes Slack-keyed person data and access for account erasure. The transaction-aware helper is called by privacy-erasure.ts
// before the tombstone clears Person.slackId. A person with no Slack id has nothing held in these rows.
//
// API:
//   deleteBotDataForSlackId(slackId) -> BotErasureCounts    one locked transaction over bot memory, access, and queue rows
//   deleteBotDataForSlackIdInTransaction(tx, slackId)       same cleanup in the caller's erasure transaction
//   deleteBotDataForPerson(personId) -> BotErasureCounts    reads Person.slackId first; zero counts when the person has none
import { db } from "../db";
import type { Prisma } from "../../generated/prisma/client";
import { personLock } from "./memory-data";

export type BotErasureCounts = { memoryFacts: number; memoryConsent: number; styleOptOut: number };

export async function deleteBotDataForSlackIdInTransaction(tx: Prisma.TransactionClient, slackId: string): Promise<BotErasureCounts> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${personLock(slackId)}))`;
  const memoryFacts = await tx.botMemoryFact.deleteMany({ where: { slackId } });
  const memoryConsent = await tx.botMemoryConsent.deleteMany({ where: { slackId } });
  const styleOptOut = await tx.botStyleOptOut.deleteMany({ where: { slackId } });
  await tx.botJob.deleteMany({ where: { ownerSlackId: slackId } });
  await tx.botOutbox.deleteMany({ where: { slackId } });
  await tx.botHelper.deleteMany({ where: { slackId } });
  await tx.botHelper.updateMany({ where: { addedBy: slackId }, data: { addedBy: "erased" } });
  await tx.botFact.updateMany({ where: { addedBy: slackId }, data: { addedBy: "erased" } });
  return { memoryFacts: memoryFacts.count, memoryConsent: memoryConsent.count, styleOptOut: styleOptOut.count };
}

export async function deleteBotDataForSlackId(slackId: string): Promise<BotErasureCounts> {
  return db().$transaction((tx) => deleteBotDataForSlackIdInTransaction(tx, slackId));
}

export async function deleteBotDataForPerson(personId: string): Promise<BotErasureCounts> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { slackId: true } });
  if (!person?.slackId) return { memoryFacts: 0, memoryConsent: 0, styleOptOut: 0 };
  return deleteBotDataForSlackId(person.slackId);
}
