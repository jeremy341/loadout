import { ADMIN_AI_RATE_LIMIT, AI_RATE_LIMIT } from "../config.js";
import { isSlackAdmin } from "../env.js";

// A sliding window per user, in memory.
//
// In memory is the right scope here: the limit exists to stop one person
// spamming the bot (and the model bill) from one process, not to enforce a
// global quota. A restart clears it, which is fine and better than the
// alternative of putting a Redis hop in front of every reply.

type Window = number[];
const buckets = new Map<string, Window>();

interface Limit {
  max: number;
  windowMs: number;
}

function limitsFor(admin: boolean): Limit {
  return admin ? ADMIN_AI_RATE_LIMIT : AI_RATE_LIMIT;
}

function key(userId: string, lane: string): string {
  return `${lane}:${userId}`;
}

/** Prune entries older than the window; return the live count. */
function prune(bucket: Window, windowMs: number, now: number): number {
  let cut = 0;
  while (cut < bucket.length && now - bucket[cut] >= windowMs) cut++;
  if (cut) bucket.splice(0, cut);
  return bucket.length;
}

export interface RateVerdict {
  allowed: boolean;
  /** Seconds until the oldest slot frees up; 0 when allowed. */
  retryAfterS: number;
  remaining: number;
}

/**
 * Check-and-record in one call, because a check that does not record is a
 * limiter nobody can use without a TOCTOU gap. `lane` separates budgets so a
 * user burning their docs-question allowance cannot also lock out the help-desk
 * title generator, which runs on a different model and a different cost.
 */
export function take(userId: string | null | undefined, lane = "chat", now = Date.now()): RateVerdict {
  if (!userId) return { allowed: true, retryAfterS: 0, remaining: Number.POSITIVE_INFINITY };
  const { max, windowMs } = limitsFor(isSlackAdmin(userId));
  const k = key(userId, lane);
  const bucket = buckets.get(k) ?? [];
  buckets.set(k, bucket);
  const used = prune(bucket, windowMs, now);
  if (used >= max) {
    const oldest = bucket[0] ?? now;
    return {
      allowed: false,
      retryAfterS: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
      remaining: 0,
    };
  }
  bucket.push(now);
  return { allowed: true, retryAfterS: 0, remaining: max - bucket.length };
}

/** Read-only peek, for /hannes-status and tests. */
export function peek(userId: string, lane = "chat", now = Date.now()): RateVerdict {
  const { max, windowMs } = limitsFor(isSlackAdmin(userId));
  const bucket = buckets.get(key(userId, lane)) ?? [];
  const used = bucket.filter((t) => now - t < windowMs).length;
  return {
    allowed: used < max,
    retryAfterS: used >= max && bucket.length ? Math.ceil(windowMs / 1000) : 0,
    remaining: Math.max(0, max - used),
  };
}

export function reset(userId?: string, lane?: string): void {
  if (!userId) return void buckets.clear();
  for (const k of [...buckets.keys()]) if (!lane || k.startsWith(`${lane}:`)) buckets.delete(k);
}

/** Drop windows that have fully expired so a long-lived process stops growing. */
export function sweep(now = Date.now()): number {
  const longest = Math.max(AI_RATE_LIMIT.windowMs, ADMIN_AI_RATE_LIMIT.windowMs);
  let removed = 0;
  for (const [k, bucket] of [...buckets]) {
    prune(bucket, longest, now);
    if (!bucket.length) {
      buckets.delete(k);
      removed++;
    }
  }
  return removed;
}

export function rateLimitMessage(verdict: RateVerdict): string {
  const mins = Math.max(1, Math.ceil(verdict.retryAfterS / 60));
  return `That's enough for now. Try again in about ${mins} minute${mins === 1 ? "" : "s"}.`;
}

if (typeof setInterval === "function") {
  const timer = setInterval(sweep, 10 * 60 * 1000);
  timer.unref?.();
}
