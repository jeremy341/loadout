// The answered-questions cache for Docs answers (the BotQaCache table). The rules match the site's (apps/landing/lib/platform/bot/qa.ts):
// a question is scrubbed and normalised before it becomes a key, an exact key wins, otherwise the best of the 200 most recently confirmed
// rows with the same numbers and programme nouns at the overlap threshold, and every hit adds one to hits.
// API: normaliseQuestion(raw), questionWords(raw), qaQuestionKey(raw), pickFuzzy(key, rows), qaStore(db, now).
import { SiteError, type QaRow, type SiteClient } from "../types";
import { minOverlapFor, sameFacts } from "../modules/docs/cacheMatch";
import { scrubQuestion } from "../modules/docs/scrub";
import type { Db, Row } from "./db";
import { TEXT_ARRAY_FROM_PARAM, iso, isoParam, newId, textArrayOf, textArrayParam } from "./sql";

const QA_SCAN = 200;
const QA_QUESTION_MAX = 500;
const QA_ANSWER_MAX = 4000;
const QA_LINKS_MAX = 10;
const QA_LINK_MAX = 300;

export function normaliseQuestion(raw: string): string {
  const words = raw.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words ? words.join(" ") : "";
}

// The unique words of a question, stop words included (the site's tokens()).
export function questionWords(text: string): string[] {
  return [...new Set(normaliseQuestion(text).split(" ").filter(Boolean))];
}

function overlap(a: string, b: string): number {
  const left = new Set(questionWords(a));
  const right = new Set(questionWords(b));
  if (left.size === 0 && right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}

// What the cache will store: a question with words, an answer of 1 to 4000 characters, and at most 10 site paths as links.
export function storableQa(input: { question: string; answer: string; links: readonly string[] }): boolean {
  const answer = input.answer.trim();
  const sitePath = (link: string) => link.length <= QA_LINK_MAX && link.startsWith("/") && !link.startsWith("//");
  return Array.from(input.question).length <= QA_QUESTION_MAX
    && answer !== "" && Array.from(answer).length <= QA_ANSWER_MAX
    && input.links.length <= QA_LINKS_MAX && input.links.every(sitePath);
}

export function qaQuestionKey(raw: string): string {
  return normaliseQuestion(scrubQuestion(raw.slice(0, QA_QUESTION_MAX * 2)));
}

export function pickFuzzy<T extends { question: string }>(key: string, rows: readonly T[]): T | null {
  const min = minOverlapFor(key);
  let best: T | null = null;
  let bestScore = -1;
  for (const row of rows) {
    const score = overlap(key, row.question);
    const better = score >= min && score > bestScore;
    if (better && sameFacts(key, row.question)) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}

type QaRecord = Row & { id: string; question: string; answer: string; links: unknown; hits: number; confirmedAt: string };

const QA_COLUMNS = `"id", "question", "answer", to_jsonb("links")::text AS "links", "hits", ${iso(`"confirmedAt"`)} AS "confirmedAt"`;

function toQa(row: QaRecord): QaRow {
  return { question: row.question, answer: row.answer, links: textArrayOf(row.links), hits: Number(row.hits), confirmedAt: row.confirmedAt };
}

export function qaStore(db: Db, now: () => Date): Pick<SiteClient, "qaGet" | "qaPut"> {
  return {
    async qaGet(question) {
      const key = qaQuestionKey(question);
      if (key === "") return null;
      const exact = await db.query<QaRecord>(`SELECT ${QA_COLUMNS} FROM "BotQaCache" WHERE "question" = $1`, [key]);
      const recent = exact[0] ? [] : await db.query<QaRecord>(`SELECT ${QA_COLUMNS} FROM "BotQaCache" ORDER BY "confirmedAt" DESC LIMIT ${QA_SCAN}`);
      const row = exact[0] ?? pickFuzzy(key, recent);
      if (!row) return null;
      const counted = await db.query<QaRecord>(`UPDATE "BotQaCache" SET "hits" = "hits" + 1 WHERE "id" = $1 RETURNING ${QA_COLUMNS}`, [row.id]);
      return counted[0] ? toQa(counted[0]) : null;
    },

    async qaPut(input) {
      const key = qaQuestionKey(input.question);
      if (key === "" || !storableQa(input)) throw new SiteError("invalid_request", 400);
      const at = isoParam(now());
      await db.query(
        `INSERT INTO "BotQaCache" ("id", "question", "answer", "links", "confirmedAt", "createdAt")
         VALUES ($1, $2, $3, ${TEXT_ARRAY_FROM_PARAM(4)}, $5::timestamp, $5::timestamp)
         ON CONFLICT ("question") DO UPDATE SET "answer" = EXCLUDED."answer", "links" = EXCLUDED."links", "confirmedAt" = EXCLUDED."confirmedAt"`,
        [newId(), key, input.answer.trim(), textArrayParam(input.links), at],
      );
    },
  };
}
