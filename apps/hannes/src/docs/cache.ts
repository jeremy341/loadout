import { db } from "../db/client.js";
import { runtime } from "../runtime.js";
import { tokenize } from "./bm25.js";
import { normalizeQuestion } from "./text.js";

// The answered-questions cache (SPEC §5.8), ported from `pixo_qa_cache` and
// reworked.
//
// Two layers on purpose. Postgres is the durable one: a restart must not re-pay
// a model call for the question that gets asked twenty times a day. The in-memory
// map is the fast and resilient one: it answers without a round trip and keeps
// working when the database is briefly unreachable, which for a help bot in a
// live Slack is the difference between "slow" and "down".
//
// THE LOAD-BEARING RULE: a cached answer is only valid for the `index_hash` it was
// generated against. `search-index.json` is served `s-maxage=31536000`, so the
// bytes can be a year old and a conditional request will not detect a change
// (§5.2). Validity therefore has to be tied to the corpus Hannes actually read,
// never to wall-clock time. A time-based TTL would happily serve an answer about
// an Ore rate that changed three weeks ago.

export type AnswerKind = "docs" | "pinned" | "supplement" | "conflict" | "no_answer" | "filtered";

/** §5.8: only a plain docs answer is cacheable. Everything else is a one-off
 *  judgement about the corpus as it stood a moment ago. */
export function cacheableKind(kind: AnswerKind): boolean {
  return kind === "docs" || kind === "pinned";
}

export interface CacheEntry {
  answer: string;
  citations: string[];
  indexHash: string;
  kind: AnswerKind;
}

interface Row extends CacheEntry {
  id?: number;
  questionNorm: string;
  tokens: string[];
  hits: number;
}

const memory = new Map<string, Row>();
const MEMORY_CAP = 400;

let stats = { hits: 0, exact: 0, overlap: 0, misses: 0, stores: 0, refused: 0, dbErrors: 0 };

/**
 * Match order is exact-then-overlap, and the overlap step is restricted to the
 * same index hash. Jaccard over token sets is deliberately used instead of
 * embedding similarity: it needs no second model call, no vector store, and it
 * fails *closed* — two questions that read differently do not share an answer,
 * which is the safe direction for a program where "does my level reset" and
 * "does my Ore reset" have different answers.
 */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  const union = setA.size + setB.size - inter;
  return union ? inter / union : 0;
}

function put(row: Row): void {
  memory.set(row.questionNorm, row);
  // Insertion-order eviction: the oldest key is the coldest in a chat log.
  if (memory.size > MEMORY_CAP) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

export interface CacheHit {
  answer: string;
  citations: string[];
  via: "exact" | "overlap";
}

/**
 * Look the question up. Returns null on any failure: a broken cache must degrade
 * to "ask the model", never to "invent an answer" or to a thrown error inside a
 * Slack event handler.
 */
export async function lookupCache(question: string, indexHash: string): Promise<CacheHit | null> {
  const norm = normalizeQuestion(question);
  if (!norm || norm.length < 8) return null; // §5.6: a two-word query is noise
  const tokens = tokenize(norm);
  const threshold = runtime.docs.qaOverlap;

  const local = memory.get(norm);
  if (local && local.indexHash === indexHash) {
    stats.hits++;
    stats.exact++;
    local.hits++;
    touch(local.id, local.questionNorm);
    return { answer: local.answer, citations: local.citations, via: "exact" };
  }

  try {
    // Awaited builders resolve to { data, error, count }, the PostgREST shape,
    // not to a bare array. Reading `.data` is the whole port cost.
    const res = await db()
      .from("hannes_qa_cache")
      .select("id, question_norm, question_tokens, answer, citations, index_hash, kind, hits")
      .eq("index_hash", indexHash)
      .limit(400);
    if (res.error) throw new Error(res.error.message);
    const rows = (res.data ?? []) as {
      id: number;
      question_norm: string;
      question_tokens: string[] | null;
      answer: string;
      citations: string[] | null;
      index_hash: string;
      kind: string | null;
      hits: number;
    }[];

    let exact: (typeof rows)[number] | undefined;
    let best: { row: (typeof rows)[number]; score: number } | undefined;
    for (const row of rows) {
      if (row.question_norm === norm) {
        exact = row;
        break;
      }
      const score = jaccard(tokens, row.question_tokens ?? []);
      if (score >= threshold && (!best || score > best.score)) best = { row, score };
    }

    const found = exact ?? best?.row;
    if (!found) {
      stats.misses++;
      return null;
    }
    if (exact) stats.exact++;
    else stats.overlap++;
    stats.hits++;

    const citations = found.citations ?? [];
    put({
      id: found.id,
      questionNorm: found.question_norm,
      tokens: found.question_tokens ?? [],
      answer: found.answer,
      citations,
      indexHash: found.index_hash,
      // A row written before the `kind` column existed is by definition a plain docs
      // answer: the other kinds became uncacheable at the same time `kind` was added.
      kind: (found.kind ?? "docs") as AnswerKind,
      hits: (found.hits ?? 0) + 1,
    });
    touch(found.id, found.question_norm);
    return { answer: found.answer, citations, via: exact ? "exact" : "overlap" };
  } catch (e) {
    // Fail closed as a miss, not as an error: the caller then answers normally.
    stats.dbErrors++;
    console.warn("[qaCache] lookup failed, treating as miss:", (e as Error).message);
    return null;
  }
}

function touch(id: number | undefined, norm: string): void {
  if (id === undefined) return;
  db()
    .from("hannes_qa_cache")
    .update({ hits: (memory.get(norm)?.hits ?? 0) + 1, last_hit_at: new Date().toISOString() })
    .eq("id", id)
    .then(() => {})
    .catch(() => {
      stats.dbErrors++;
    });
}

/**
 * Store an answer. `kind` decides eligibility here rather than at every call
 * site, because the rule "never cache a NO_ANSWER" is exactly the kind of rule
 * that gets forgotten by the fourth caller.
 */
export async function storeCache(question: string, entry: CacheEntry): Promise<boolean> {
  if (!cacheableKind(entry.kind)) {
    stats.refused++;
    return false;
  }
  if (!entry.answer.trim() || !entry.indexHash) return false;

  const questionNorm = normalizeQuestion(question);
  const tokens = tokenize(questionNorm);
  put({ id: undefined, questionNorm, tokens, hits: 0, ...entry });
  stats.stores++;

  try {
    const res = await db()
      .from("hannes_qa_cache")
      .upsert(
        {
          question_norm: questionNorm,
          question_tokens: tokens,
          answer: entry.answer,
          citations: entry.citations,
          index_hash: entry.indexHash,
          hits: 0,
          created_at: new Date().toISOString(),
        },
        { onConflict: "question_norm,index_hash" },
      );
    if (res.error) throw new Error(res.error.message);
    return true;
  } catch (e) {
    // The memory row already landed, so the cache still works for this process.
    stats.dbErrors++;
    console.warn("[qaCache] persist failed (memory cache still valid):", (e as Error).message);
    return false;
  }
}

/**
 * Drop rows generated against a corpus this process has never seen. Called after
 * a successful index refresh whose hash changed.
 */
export async function reapStaleRows(indexHash: string): Promise<number> {
  for (const [k, row] of [...memory]) if (row.indexHash !== indexHash) memory.delete(k);
  try {
    const res = await db().from("hannes_qa_cache").delete().neq("index_hash", indexHash);
    if (res.error) throw new Error(res.error.message);
    return res.data?.length ?? 0;
  } catch (e) {
    console.warn("[qaCache] reap failed:", (e as Error).message);
    return 0;
  }
}

export function cacheStats(): { size: number; hits: number; misses: number; hitRate: number; exact: number; overlap: number; stores: number; refused: number; dbErrors: number } {
  const total = stats.hits + stats.misses;
  return { size: memory.size, ...stats, hitRate: total ? stats.hits / total : 0 };
}

/** Test seam. */
export function _resetCacheForTests(): void {
  memory.clear();
  stats = { hits: 0, exact: 0, overlap: 0, misses: 0, stores: 0, refused: 0, dbErrors: 0 };
}

export type { Row as CacheRow };
