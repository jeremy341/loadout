// For race tests: hold a row in one transaction, start the call under test, and release once the database shows where it is.
import { db } from "./db";
import type { Prisma } from "../generated/prisma/client";

export async function transactionBackendPid(tx: Prisma.TransactionClient): Promise<number> {
  const rows = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid()::int AS "pid"`;
  return rows[0]!.pid;
}

export async function blockedStatements(blockerPid?: number): Promise<number> {
  if (blockerPid !== undefined) {
    const rows = await db().$queryRaw<{ n: number }[]>`
      WITH RECURSIVE blocked("pid") AS (
        SELECT activity.pid
        FROM pg_stat_activity activity
        WHERE activity.datname = current_database()
          AND ${blockerPid} = ANY(pg_blocking_pids(activity.pid))
        UNION
        SELECT activity.pid
        FROM pg_stat_activity activity
        JOIN blocked blocker ON blocker.pid = ANY(pg_blocking_pids(activity.pid))
        WHERE activity.datname = current_database()
      )
      SELECT count(*)::int AS "n" FROM blocked`;
    return rows[0]?.n ?? 0;
  }
  const rows = await db().$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS "n" FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return rows[0]?.n ?? 0;
}

// Resolves once `waiting` statements are queued behind blockerPid, including statements blocked transitively by another waiter,
// or once `pending` finishes. Scoping to the lock-owning transaction keeps parallel tests from satisfying each other's barrier.
// Without a blocker pid, this retains the database-wide check for callers that do not have a transaction to identify.
export async function settledOrBlocked(pending: Promise<unknown>, waiting = 1, blockerPid?: number): Promise<void> {
  let settled = false;
  const mark = () => {
    settled = true;
  };
  void pending.then(mark, mark);
  const deadline = Date.now() + 3000;
  while (!settled && (await blockedStatements(blockerPid)) < waiting) {
    if (Date.now() > deadline) throw new Error(`fewer than ${waiting} statements waited on a lock`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
