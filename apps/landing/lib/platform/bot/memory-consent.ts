// Opt-out and account erasure share the same per-person transaction lock.
import type { Prisma } from "../../generated/prisma/client";
import { db } from "../db";
import type { ConsentWrite } from "./memory";

export type MemoryOwner = Pick<ConsentWrite, "slackId">;

// Also acquired by account erasure.
export function personLock(slackId: string): string {
  return `bot-memory:${slackId}`;
}

export function withPersonLock<T>(
  person: MemoryOwner,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${personLock(person.slackId)}))`;
    return write(tx);
  });
}

export async function setConsent(slackId: string, optedIn: false): Promise<void> {
  const where = { slackId };
  await withPersonLock(where, async (tx) => {
    await tx.botMemoryConsent.upsert({ where, update: { optedIn }, create: { slackId, optedIn } });
    await tx.botMemoryFact.deleteMany({ where });
  });
}
