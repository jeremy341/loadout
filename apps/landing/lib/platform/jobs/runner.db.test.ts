import { afterAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { JOBS } from "./registry";
import { runJob } from "./runner";

// queue-health only reads, so it can stand in for a job that fails. Its own run is put back afterwards.
const job = JOBS["queue-health"];
const original = job.run;

describe.skipIf(!process.env.DATABASE_URL)("a job that throws", () => {
  const started = new Date("2001-01-01T00:00:00Z");
  afterAll(async () => {
    job.run = original;
    await db().jobRun.deleteMany({ where: { job: "queue-health", startedAt: started } });
  });

  test("ends its row as error with the error name only, never stuck at running", async () => {
    job.run = async () => {
      throw new TypeError("detail that must not be stored");
    };
    expect(await runJob("queue-health", "manual", started)).toEqual({ code: "error", job: "queue-health", errorName: "TypeError" });
    const rows = await db().jobRun.findMany({ where: { job: "queue-health", startedAt: started } });
    expect(rows.map((row) => [row.status, row.detail, row.finishedAt !== null])).toEqual([["error", { error: "TypeError" }, true]]);
  });
});
