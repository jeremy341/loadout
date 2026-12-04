// Persisted scheduled work (SPEC §7.3).
//
// Pixl kept reminders, countdowns and poll closes in `setTimeout` calls, so **every pending
// one was lost on a deploy** — a reminder that silently never fires is worse than one that
// refuses to be set. Hannes stores them in `hannes_jobs` and runs one in-process ticker.
//
// Claiming is a conditional update, the same pattern the ticket and ship transitions use:
// `where id = $1 and done_at is null and (claimed_at is null or claimed_at < stale)` returns
// the row only for whoever wins. Two instances, or a restart mid-tick, therefore cannot run
// the same reminder twice, and a job that crashed half-way is retried after the stale window
// rather than wedged forever.

import { sql } from "./db/client.js";
import { runtime } from "./runtime.js";
import { debug } from "./slack/logs.js";

export type JobKind = "reminder" | "countdown" | "poll_close" | "docs_refresh" | "compact";

export interface JobRow {
  id: string;
  kind: JobKind;
  owner_slack_id: string | null;
  channel_id: string | null;
  run_at: string;
  payload: Record<string, unknown>;
  attempts: number;
}

export type JobHandler = (job: JobRow) => Promise<void>;

const handlers = new Map<JobKind, JobHandler>();
/** A job whose handler has not returned in this window is assumed crashed and re-claimable. */
const STALE_CLAIM_MINUTES = 5;
const MAX_ATTEMPTS = 3;
const TICK_MS = 15_000;

export function registerHandler(kind: JobKind, fn: JobHandler): void {
  handlers.set(kind, fn);
}

let seq = 0;
function jobId(kind: JobKind): string {
  seq = (seq + 1) % 100_000;
  return `${kind}-${Date.now().toString(36)}-${seq.toString(36)}`;
}

/**
 * Queue a job. `runAt` is an absolute instant, stored as a timestamptz, so a restart or a
 * clock shift cannot turn a 10-minute reminder into one that fires immediately.
 */
export async function enqueue(
  kind: JobKind,
  runAt: Date,
  payload: Record<string, unknown>,
  opts: { id?: string; ownerSlackId?: string | null; channelId?: string | null } = {},
): Promise<string | null> {
  const id = opts.id ?? jobId(kind);
  try {
    // `on conflict do nothing` is what makes re-arming at boot idempotent: the same job id
    // is used deliberately by callers that must not stack up across restarts.
    await sql`
      insert into hannes_jobs (id, kind, owner_slack_id, channel_id, run_at, payload)
      values (${id}, ${kind}, ${opts.ownerSlackId ?? null}, ${opts.channelId ?? null}, ${runAt.toISOString()}, ${payload as never})
      on conflict (id) do nothing`;
    return id;
  } catch (e) {
    console.error(`[jobs] enqueue ${kind} failed:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}

export async function cancelJob(id: string): Promise<boolean> {
  try {
    const rows = await sql`update hannes_jobs set done_at = now() where id = ${id} and done_at is null returning id`;
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function claim(id: string): Promise<JobRow | null> {
  const rows = (await sql.unsafe(
    `update hannes_jobs
        set claimed_at = now(), attempts = attempts + 1, last_error = null
      where id = $1
        and done_at is null
        and (claimed_at is null or claimed_at < now() - ($2 || ' minutes')::interval)
      returning id, kind, owner_slack_id, channel_id, run_at, payload, attempts`,
    [id, String(STALE_CLAIM_MINUTES)],
  )) as unknown as JobRow[];
  return rows[0] ?? null;
}

async function markDone(id: string, error?: string): Promise<void> {
  if (error) {
    await sql`update hannes_jobs set claimed_at = null, last_error = ${error.slice(0, 500)} where id = ${id}`;
    return;
  }
  await sql`update hannes_jobs set done_at = now(), claimed_at = null where id = ${id}`;
}

/** Due jobs, oldest first. Failed ones become claimable again after the stale window. */
export async function dueJobs(limit = 20): Promise<string[]> {
  const rows = (await sql.unsafe(
    `select id from hannes_jobs
      where done_at is null
        and run_at <= now()
        and attempts < $2
        and (claimed_at is null or claimed_at < now() - ($3 || ' minutes')::interval)
      order by run_at
      limit $1`,
    [String(limit), String(MAX_ATTEMPTS), String(STALE_CLAIM_MINUTES)],
  )) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

export async function runTick(): Promise<number> {
  let ran = 0;
  for (const id of await dueJobs()) {
    const job = await claim(id);
    if (!job) continue; // Another tick or instance won it.
    const fn = handlers.get(job.kind);
    if (!fn) {
      // An unregistered kind means the code changed under a queued row. Fail loudly once
      // rather than retrying a job nothing can run.
      await markDone(id, `no handler for ${job.kind}`);
      console.error(`[jobs] ${id}: no handler registered for kind "${job.kind}"`);
      continue;
    }
    try {
      await fn(job);
      await markDone(id);
      ran++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await markDone(id, msg);
      console.error(`[jobs] ${job.kind} ${id} failed (attempt ${job.attempts}):`, msg);
    }
  }
  return ran;
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startJobTicker(): void {
  if (timer) return;
  timer = setInterval(() => {
    runTick().catch((e) => console.error("[jobs] tick failed:", e instanceof Error ? e.message : String(e)));
  }, TICK_MS);
  timer.unref?.();
  // Catch up on whatever came due while the process was down, once, on boot.
  void runTick().then((n) => n && debug(`[jobs] ran ${n} overdue job(s) at boot`));
}

export function stopJobTicker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/** For /hannes-status and the healthz payload. */
export async function jobBacklog(): Promise<{ pending: number; oldest_due_s: number | null }> {
  const rows = (await sql.unsafe(
    `select count(*)::int as n,
            greatest(0, extract(epoch from (now() - min(run_at))))::int as oldest
       from hannes_jobs where done_at is null`,
  )) as unknown as { n: number; oldest: number }[];
  const row = rows[0] ?? { n: 0, oldest: 0 };
  return { pending: Number(row.n ?? 0), oldest_due_s: Number(row.n) > 0 ? Number(row.oldest ?? 0) : null };
}

/** Jobs are useless without the DB; callers check this before promising anything. */
export function jobsEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/** Where a job's output goes when the requester has no channel to point at. */
export function defaultJobChannel(): string | null {
  return runtime.helpChannel ?? runtime.mainChannel;
}
