// For race tests: hold a row in one transaction, start the call under test, and release once the database shows where it is.
import { db } from "./db";

async function blockedStatements(): Promise<number> {
  const rows = await db().$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS "n" FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return rows[0]?.n ?? 0;
}

// Resolves once `waiting` statements in this database are queued on a lock, or once `pending` finishes. Code that never takes the
// lock finishes instead of waiting, so the test goes on to its assertions and fails there.
export async function settledOrBlocked(pending: Promise<unknown>, waiting = 1): Promise<void> {
  let settled = false;
  const mark = () => {
    settled = true;
  };
  void pending.then(mark, mark);
  const deadline = Date.now() + 3000;
  while (!settled && (await blockedStatements()) < waiting) {
    if (Date.now() > deadline) throw new Error(`fewer than ${waiting} statements waited on a lock`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
