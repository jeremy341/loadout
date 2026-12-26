import { recordAudit } from "../audit";
import { db } from "../db";
import { memoryFactView, memoryViewAuditRow, MEMORY_RETENTION_DAYS, type MemoryFactView } from "./memory";

export { personLock, setConsent } from "./memory-consent";

const DAY_MS = 86_400_000;
const FACT_SELECT = { id: true, text: true, sourceTs: true, createdAt: true, updatedAt: true } as const;

// No consent row means on: the bot learns until someone says "memory off" (apps/bot/src/db/memory.ts).
export async function memoryFor(slackId: string): Promise<{ optedIn: boolean; facts: MemoryFactView[] }> {
  const consent = await db().botMemoryConsent.findUnique({ where: { slackId }, select: { optedIn: true } });
  const facts = await db().botMemoryFact.findMany({ where: { slackId }, orderBy: { createdAt: "asc" }, select: FACT_SELECT });
  return { optedIn: consent?.optedIn ?? true, facts: facts.map((fact) => memoryFactView(fact)) };
}

export async function recordMemoryView(viewerSlackId: string, slackId: string, reason: string): Promise<void> {
  await recordAudit(db(), memoryViewAuditRow(viewerSlackId, slackId, reason));
}

export async function forgetFacts(slackId: string, id: string | null): Promise<number> {
  const removed = await db().botMemoryFact.deleteMany({ where: { slackId, ...(id ? { id } : {}) } });
  return removed.count;
}

export async function cleanupBotMemory(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - MEMORY_RETENTION_DAYS * DAY_MS);
  const removed = await db().botMemoryFact.deleteMany({ where: { updatedAt: { lt: cutoff } } });
  return removed.count;
}
