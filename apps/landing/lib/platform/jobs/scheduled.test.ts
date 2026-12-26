// The server's crontab (scripts/deploy-nest.sh) calls each job through scripts/run-cron-job.sh, which sends a POST. A route
// file with a job's own name takes precedence over app/api/cron/[job], so it has to accept that request too.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isJobName, JOB_NAMES } from "./registry";

const app = join(import.meta.dir, "../../..");
const read = (path: string) => readFileSync(join(app, path), "utf8");
const scheduled = [...read("scripts/deploy-nest.sh").matchAll(/run-cron-job\.sh ([a-z-]+) /g)].map((match) => match[1]);
const accepted = (/^ {2}([a-z|-]+)\) ;;/m.exec(read("scripts/run-cron-job.sh"))?.[1] ?? "").split("|");

describe("every scheduled job", () => {
  test("is read from the crontab", () => {
    expect(scheduled).toContain("session-cleanup");
    expect(scheduled).toContain("fraud-precheck");
  });

  // Nothing else runs a job on the host, so one left out of the crontab never happens.
  test("leaves no registered job out", () => {
    expect(JOB_NAMES.filter((job) => !scheduled.includes(job))).toEqual([]);
  });

  test("runs the account erasure once a day", () => {
    expect(read("scripts/deploy-nest.sh")).toMatch(/^\d+ \d+ \* \* \* root bash \S+run-cron-job\.sh erasure /m);
  });

  test.each(scheduled)("%s is a registered job the script accepts, at an address that takes POST", async (job) => {
    expect(isJobName(job)).toBe(true);
    expect(accepted).toContain(job);
    const own = `app/api/cron/${job}/route.ts`;
    const handler = await import(join(app, existsSync(join(app, own)) ? own : "app/api/cron/[job]/route.ts"));
    expect(typeof handler.POST).toBe("function");
  });
});
