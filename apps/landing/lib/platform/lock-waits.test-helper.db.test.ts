import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked } from "./lock-waits.test-helper";

const RUN = `lockwait-${Date.now().toString(36)}`;
const personIds: string[] = [];

async function waitForWaiter(blockerPid: number): Promise<void> {
  const deadline = Date.now() + 3000;
  while (Date.now() <= deadline) {
    const rows = await db().$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS "n"
      FROM pg_stat_activity activity
      WHERE activity.datname = current_database()
        AND ${blockerPid} = ANY(pg_blocking_pids(activity.pid))`;
    if ((rows[0]?.n ?? 0) > 0) return;
    await Bun.sleep(20);
  }
  throw new Error("the unrelated statement did not wait on its row lock");
}

describe.skipIf(!process.env.DATABASE_URL)("lock wait test helper", () => {
  afterAll(async () => {
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("does not mistake another transaction's lock wait for the pending operation", async () => {
    const person = await db().person.create({
      data: { email: `${RUN}@example.test`, displayName: "Lock wait helper" },
      select: { id: true },
    });
    personIds.push(person.id);

    let releaseHolder!: () => void;
    let announceHolder!: (pid: number) => void;
    const release = new Promise<void>((resolve) => { releaseHolder = resolve; });
    const holderReady = new Promise<number>((resolve) => { announceHolder = resolve; });
    const holder = db().$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid()::int AS "pid"`;
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${person.id} FOR UPDATE`;
      announceHolder(rows[0]!.pid);
      await release;
    });

    let unrelatedWaiter: Promise<unknown> | undefined;
    try {
      const holderPid = await holderReady;
      unrelatedWaiter = db().$transaction((tx) => tx.person.update({
        where: { id: person.id },
        data: { displayName: "Waiting on another transaction" },
      }));
      await waitForWaiter(holderPid);

      const started = Date.now();
      await db().$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid()::int AS "pid"`;
        await settledOrBlocked(new Promise((resolve) => setTimeout(resolve, 100)), 1, rows[0]!.pid);
      });
      expect(Date.now() - started).toBeGreaterThanOrEqual(75);
    } finally {
      releaseHolder();
      await Promise.allSettled([holder, ...(unrelatedWaiter ? [unrelatedWaiter] : [])]);
    }
  });
});
