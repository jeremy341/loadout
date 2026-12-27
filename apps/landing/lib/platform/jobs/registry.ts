// The job registry: the list of scheduled jobs with a one-line description and the function that runs them. The cron
// route (app/api/cron/[job]) and the manual wrapper (scripts/run-job.ts) both dispatch through here, so a job added to
// JOBS is at once runnable by hand and scheduled by the Nest deploy (the /etc/cron.d/loadout file that scripts/deploy-nest.sh writes).
//
// Server only. The functions read and write through the platform modules (hackatime/data, stats-data, db); each returns
// a small JSON summary that the runner stores on the JobRun row. Summaries carry counts and fixed words only: never a
// person id, a handle, a Hackatime id or an upstream response body.
//
// API:
//   type JobName                          Includes the scheduled platform jobs, the fail-closed fraud jobs and the gated erasure job.
//   type JobSummary                       a small JSON value for JobRun.detail
//   JOBS                                  the registry: name -> { description, run }
//   JOB_NAMES                             the names in registration order
//   isJobName(name)                       whether the route should look the name up at all
import type { Prisma } from "../../generated/prisma/client";
import { runAutoTidy } from "./jobs/auto-tidy";
import { runErasureJob } from "./jobs/erasure";
import { runHackatimeSync } from "./jobs/hackatime-sync";
import { runQueueHealth } from "./jobs/queue-health";
import { syncAirbridge } from "../airbridge";
import { runRateLimitCleanup } from "./jobs/rate-limit-cleanup";
import { runReviewAssignments } from "./jobs/review-assignments";
import { runSessionCleanup } from "./jobs/session-cleanup";
import { runSponsorCleanup } from "./jobs/sponsor-cleanup";
import { runStatsSnapshot } from "./jobs/stats-snapshot";
import { sweepFraudy } from "../fraud/fraudy";
import { sweepPrecheck } from "../fraud/precheck-data";
import { syncRobert } from "../fraud/robert-sync";

export type JobSummary = Prisma.InputJsonValue;

export type JobDefinition = {
  // One line a staff member reads next to a JobRun row in a log; not shown to builders.
  description: string;
  // Runs the whole job once. `now` is passed in so the runner is reproducible and the job never reads the wall clock
  // itself. A run that dies mid-way leaves its "running" JobRun row behind — that is what the 10 minute lock absorbs.
  run: (now: Date) => Promise<JobSummary>;
};

export type JobName =
  | "hackatime-sync"
  | "stats-snapshot"
  | "queue-health"
  | "review-assignments"
  | "rate-limit-cleanup"
  | "session-cleanup"
  | "sponsor-cleanup"
  | "fraud-precheck"
  | "fraud-robert-sync"
  | "erasure"
  | "auto-tidy"
  | "airbridge-sync";

function fraudSummary(result: PromiseSettledResult<unknown>): JobSummary {
  if (result.status === "rejected") return { status: "failed" };
  if (result.value && typeof result.value === "object" && "disabled" in result.value && result.value.disabled === true) {
    return { status: "skipped: not configured" };
  }
  return result.value as JobSummary;
}

async function runFraudPrecheck(now: Date): Promise<JobSummary> {
  const [precheck, fraudy] = await Promise.allSettled([sweepPrecheck({ now: () => now }), sweepFraudy({ now: () => now })]);
  if (precheck.status === "rejected" && fraudy.status === "rejected") throw new Error("Fraud precheck services failed");
  return { precheck: fraudSummary(precheck), fraudy: fraudSummary(fraudy) };
}

async function runFraudRobertSync(now: Date): Promise<JobSummary> {
  return fraudSummary({ status: "fulfilled", value: await syncRobert({ now: () => now }) });
}

export const JOBS: Readonly<Record<JobName, JobDefinition>> = Object.freeze({
  "hackatime-sync": {
    description: "Syncs Hackatime hours for every linked, unbanned person, one at a time with a second between them.",
    run: runHackatimeSync,
  },
  "stats-snapshot": {
    description: "Writes today's StatSnapshot rows (overview, tracks, both leaderboards). Safe to run twice a day.",
    run: runStatsSnapshot,
  },
  "queue-health": {
    description: "Counts the review-queue ships waiting too long and the failing or stuck BotOutbox rows. Reads only.",
    run: runQueueHealth,
  },
  "review-assignments": {
    description: "Reminds reviewers of re-shipped ships and returns overdue ones to the queue; off unless LOADOUT_REVIEW_ASSIGNMENT_REMINDERS is on.",
    run: (now) => runReviewAssignments(now),
  },
  "session-cleanup": {
    description: "Removes expired sessions, old bot cache rows, and other data past retention.",
    run: runSessionCleanup,
  },
  "sponsor-cleanup": {
    description: "Deletes sponsor guest accounts older than 20 minutes, with everything they wrote. Reports counts only.",
    run: runSponsorCleanup,
  },
  "rate-limit-cleanup": {
    description: "Drops RateLimitHit windows that ended more than a day ago. Reports only the number removed.",
    run: runRateLimitCleanup,
  },
  erasure: {
    description: "Completes due account erasures; disabled unless LOADOUT_ERASURE_JOB_ENABLED is exactly 1.",
    run: runErasureJob,
  },
  "fraud-precheck": {
    description: "Runs the configured fail-closed precheck and Fraudy sweeps; unconfigured services are recorded as skipped.",
    run: runFraudPrecheck,
  },
  "fraud-robert-sync": {
    description: "Syncs parked ships with Robert when its URL and key are configured; otherwise records a skipped run.",
    run: runFraudRobertSync,
  },
  "auto-tidy": {
    description: "Releases idle order claims, lapses unanswered Custom Order quotes and closes ended community goals. Each can be undone.",
    run: (now) => runAutoTidy(now),
  },
  "airbridge-sync": {
    description: "Reads what the Unified Database approved for each submitted record; off until Airbridge and Airtable are set up.",
    run: async (now) => {
      const result = await syncAirbridge({ now });
      // Every read failing is an outage, so the run is recorded as failed and cron sees it.
      if (!("disabled" in result) && result.checked > 0 && result.errors === result.checked) throw new Error("Airbridge sync read nothing");
      return fraudSummary({ status: "fulfilled", value: result });
    },
  },
});

export const JOB_NAMES: readonly JobName[] = Object.keys(JOBS) as JobName[];

export function isJobName(name: string): name is JobName {
  return Object.prototype.hasOwnProperty.call(JOBS, name);
}
