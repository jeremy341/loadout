import type { PrismaClient } from "../../generated/prisma/client";
import { holdsLock, lockReleaseAt } from "./lock";

export type JobRunClient = Pick<PrismaClient, "jobRun" | "$transaction">;
export type JobRunClaim = { locked: true; releaseAt: Date } | { locked: false; row: { id: string } };

// Every entry point uses the same advisory key and claim transaction. This keeps dedicated cron routes and the
// registry runner from starting the same scheduled job at once.
export async function claimJobRun(
  client: JobRunClient,
  job: string,
  trigger: "cron" | "manual",
  now: Date,
): Promise<JobRunClaim> {
  return client.$transaction(async (tx) => {
    // The ::text cast matters: pg_advisory_xact_lock returns void, which the Prisma pg adapter cannot deserialize.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`job:${job}`}))::text`;
    const latest = await tx.jobRun.findFirst({
      where: { job, status: "running" },
      select: { startedAt: true },
      orderBy: { startedAt: "desc" },
    });
    if (latest && holdsLock([{ startedAt: latest.startedAt }], now)) {
      return { locked: true, releaseAt: lockReleaseAt(latest.startedAt) } as const;
    }
    const row = await tx.jobRun.create({
      data: { job, trigger, status: "running", startedAt: now },
      select: { id: true },
    });
    return { locked: false, row } as const;
  });
}
