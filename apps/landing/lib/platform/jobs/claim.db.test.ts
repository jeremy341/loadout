import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { claimJobRun } from "./claim";
import { LOCK_MS } from "./lock";

const job = `claim-audit-${randomUUID()}`;
const now = new Date("2026-12-10T12:00:00.000Z");

describe.skipIf(!process.env.DATABASE_URL)("claimJobRun in the database", () => {
  afterAll(async () => {
    await db().jobRun.deleteMany({ where: { job } });
  });

  test("the first claim starts a run and a claim inside the lock window is refused", async () => {
    const first = await claimJobRun(db(), job, "manual", now);
    expect(first.locked).toBe(false);
    if (first.locked) return;
    expect(await db().jobRun.findUnique({ where: { id: first.row.id } })).toMatchObject({ job, status: "running", trigger: "manual", startedAt: now });

    const refused = await claimJobRun(db(), job, "cron", new Date(now.getTime() + 60_000));
    expect(refused).toEqual({ locked: true, releaseAt: new Date(now.getTime() + LOCK_MS) });
    expect(await db().jobRun.count({ where: { job } })).toBe(1);
  });
});
