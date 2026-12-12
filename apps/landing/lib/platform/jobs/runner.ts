// The job runner: the one place that turns "a request to run a job" into JobRun rows. Both callers — the cron route
// (app/api/cron/[job]) and the manual wrapper (scripts/run-job.ts) — go through runJob, so the record is the same
// whichever way a job started.
//
// The rules, per the JobRun table comment (prisma/schema.prisma, "Scheduled work"):
//   - inserts a row with status "running" before the job starts, then finishes that row with "ok" or "error". Only
//     the row this run created is ever written again; the runner never edits or deletes another run's rows.
//   - refuses to start while a "running" row of the same job started less than LOCK_MINUTES ago (lock.ts). A dead
//     process leaves a "running" row behind on purpose — the lock waits it out instead of clearing it, so the rows
//     stay an honest log (who ran, when, for how long).
//   - an error row keeps the Error name only, never the message: a message can carry database detail.
//
// API:
//   type JobRunResult                ok | error | locked | unknown-job
//   runJob(name, trigger, now?)      checks the lock, records the run, executes the registry function
import type { Prisma } from "../../generated/prisma/client";
import { db } from "../db";
import { claimJobRun } from "./claim";
import { isJobName, JOBS, type JobName } from "./registry";

export type JobRunResult =
  | { code: "ok"; job: JobName; detail: Prisma.InputJsonValue }
  | { code: "error"; job: JobName; errorName: string }
  | { code: "locked"; job: JobName; releaseAt: Date }
  | { code: "unknown-job" };

export async function runJob(
  name: string,
  trigger: "cron" | "manual",
  now: Date = new Date(),
): Promise<JobRunResult> {
  if (!isJobName(name)) return { code: "unknown-job" };

  const claimed = await claimJobRun(db(), name, trigger, now);
  if (claimed.locked) return { code: "locked", job: name, releaseAt: claimed.releaseAt };
  const run = claimed.row;
  try {
    const detail = await JOBS[name].run(now);
    await db().jobRun.update({ where: { id: run.id }, data: { status: "ok", finishedAt: new Date(), detail } });
    return { code: "ok", job: name, detail };
  } catch (e) {
    const errorName = (e as Error)?.name ?? "error";
    await db().jobRun.update({
      where: { id: run.id },
      data: { status: "error", finishedAt: new Date(), detail: { error: errorName } },
    });
    return { code: "error", job: name, errorName };
  }
}
