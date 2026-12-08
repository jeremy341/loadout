// The answered-questions cache for docs answers (the BotQaCache table). Server only. The rules are in qa.ts.
//
// API:
//   getQa(question, now?) -> QaHit | null     exact scrubbed, normalised match first, then the best of the 200 most recently confirmed
//                                             with the same numbers and programme nouns at 0.8 overlap or more (higher for long questions). Every hit adds one to hits. stale is true after 30 days.
//   putQa(row, now?) -> QaHit | null          stores or refreshes an answer and its confirmation date under the scrubbed question; null for a blank one
import { db } from "../db";
import { isStale, pickFuzzy, QA_SCAN, qaQuestionKey, qaRetentionCutoff } from "./qa";

export type QaHit = { question: string; answer: string; links: string[]; hits: number; confirmedAt: string; stale: boolean };

// An answer goes 90 days after it was last confirmed, and in any case 90 days after the question was first stored.
export async function cleanupBotQa(now = new Date()): Promise<number> {
  const cutoff = qaRetentionCutoff(now);
  const result = await db().botQaCache.deleteMany({ where: { OR: [{ confirmedAt: { lt: cutoff } }, { createdAt: { lt: cutoff } }] } });
  return result.count;
}

export async function getQa(question: string, now = new Date()): Promise<QaHit | null> {
  const key = qaQuestionKey(question);
  if (key === "") return null;
  const exact = await db().botQaCache.findUnique({ where: { question: key } });
  const row = exact ?? pickFuzzy(key, await db().botQaCache.findMany({ orderBy: { confirmedAt: "desc" }, take: QA_SCAN }));
  if (!row) return null;
  const counted = await db().botQaCache.update({ where: { id: row.id }, data: { hits: { increment: 1 } } });
  return {
    question: counted.question,
    answer: counted.answer,
    links: counted.links,
    hits: counted.hits,
    confirmedAt: counted.confirmedAt.toISOString(),
    stale: isStale(counted.confirmedAt, now),
  };
}

export async function putQa(input: { question: string; answer: string; links: string[] }, now = new Date()): Promise<QaHit | null> {
  const key = qaQuestionKey(input.question);
  if (key === "") return null;
  const row = await db().botQaCache.upsert({
    where: { question: key },
    update: { answer: input.answer, links: input.links, confirmedAt: now },
    create: { question: key, answer: input.answer, links: input.links, confirmedAt: now },
  });
  return {
    question: row.question,
    answer: row.answer,
    links: row.links,
    hits: row.hits,
    confirmedAt: row.confirmedAt.toISOString(),
    stale: false,
  };
}
