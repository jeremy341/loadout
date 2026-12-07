// Expires historical bot answer cache rows.
import { db } from "../db";
import { qaRetentionCutoff } from "./qa";

// An answer goes 90 days after it was last confirmed, and in any case 90 days after the question was first stored.
export async function cleanupBotQa(now = new Date()): Promise<number> {
  const cutoff = qaRetentionCutoff(now);
  const result = await db().botQaCache.deleteMany({ where: { OR: [{ confirmedAt: { lt: cutoff } }, { createdAt: { lt: cutoff } }] } });
  return result.count;
}
