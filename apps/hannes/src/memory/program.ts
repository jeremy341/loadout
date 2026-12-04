import { db, dbEnabled } from "../db/client.js";
import { isIdentityFact } from "./identityFilter.js";

// Program-level memory: durable notes about LOADOUT that admins add by hand,
// e.g. "the ESP32 restock is pending a supplier answer".
//
// Ported from `pixorpheus/src/memory/program.ts` with the bug the spec calls out
// fixed. The original `removeProgramFact` deleted **by fact value**, so two
// identical rows were removed by one call and a near-duplicate could not be
// removed at all. Here the row is an ordered array and removal is by 1-based
// position, which is what the `/hannes-forget` UI can actually show.
//
// These facts are advisory context, not authority: §0.1 makes the live docs win
// over anything stored here, and src/ai/pinned.ts is deliberately built to force
// retrieval rather than to answer from a stored string.

const ROW_ID = 1;

let cache: string[] = [];

function clean(facts: unknown): string[] {
  if (Array.isArray(facts)) return facts.filter((f): f is string => typeof f === "string" && f.trim().length > 0);
  if (typeof facts === "string") {
    try {
      return clean(JSON.parse(facts));
    } catch {
      return [];
    }
  }
  return [];
}

export async function loadProgramMemory(): Promise<string[]> {
  if (!dbEnabled()) return cache;
  try {
    const { data } = await db().from("hannes_program_memory").select("facts").eq("id", ROW_ID).maybeSingle();
    cache = data ? clean(data.facts) : [];
  } catch (e) {
    console.warn("[memory] loadProgramMemory failed:", (e as Error).message);
  }
  return cache;
}

/** Synchronous read of what was loaded at boot. */
export function programFacts(): string[] {
  return cache;
}

async function persist(facts: string[]): Promise<boolean> {
  cache = facts;
  if (!dbEnabled()) return true;
  try {
    const res = await db()
      .from("hannes_program_memory")
      .upsert(
        { id: ROW_ID, facts, updated_at: new Date().toISOString() },
        { onConflict: "id" },
      );
    return !res.error;
  } catch (e) {
    console.error("[memory] program memory persist failed:", (e as Error).message);
    return false;
  }
}

export interface ProgramFactResult {
  ok: boolean;
  index: number;
  message: string;
}

export async function addProgramFact(fact: string, authorId: string | null): Promise<ProgramFactResult> {
  const text = fact.trim().slice(0, 300);
  if (text.length < 3) return { ok: false, index: -1, message: "That fact is too short." };
  // An admin note is still not allowed to hold someone's identity data.
  if (isIdentityFact(text)) return { ok: false, index: -1, message: "That reads like personal data about someone. Not storing it." };
  const next = [...cache, `${text}${authorId ? ` (added by ${authorId})` : ""}`];
  const ok = await persist(next);
  return { ok, index: next.length, message: ok ? `Recorded as #${next.length}.` : "Could not save that." };
}

/**
 * Remove one fact by its 1-based position. Position, not value: two identical
 * notes are two entries and deleting #3 must not delete #7 as well.
 */
export async function removeProgramFact(index: number): Promise<ProgramFactResult> {
  if (!Number.isInteger(index) || index < 1 || index > cache.length) {
    return { ok: false, index, message: `There is no fact #${index}. ${cache.length} stored.` };
  }
  const next = cache.filter((_, i) => i !== index - 1);
  const ok = await persist(next);
  return { ok, index, message: ok ? `Removed #${index}.` : "Could not remove that." };
}

export function listProgramFacts(): string[] {
  return cache.map((f, i) => `${i + 1}. ${f}`);
}

export function _setProgramCacheForTests(facts: string[]): void {
  cache = [...facts];
}
