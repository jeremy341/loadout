// session-cleanup: the scheduled retention sweep. It deletes Session rows whose expiry has passed (readViewer() already refuses
// an expired session, so this changes no access decision), WebhookReplay rows past the webhook tolerance, notifications past
// their retention, AuditEvent rows older than AUDIT_RETENTION_DAYS, the bot's QA cache past 90 days, the bot's memory facts 180 days
// after they were last updated, the bot's channel summaries 60 days after their day, and the bot's sent outbox rows 7 days after they were
// sent (channel invites and failed rows are kept; see cleanupBotOutbox). Each sweep runs
// on its own: one that throws does not stop the rest, and once all have run the job fails, so the runner records the run as an
// error. The summary and the error name hold counts and step names only: no token hashes, person ids, email addresses or audit
// payloads leave the job.
//
// Server only (uses the database and deletes rows).
import type { JobSummary } from "../registry";
import { purgeExpiredSessions } from "../../session";
import { db } from "../../db";
import { cleanupOldNotifications } from "../../notifications-data";
import { cleanupBotQa } from "../../bot/qa-data";
import { cleanupBotMemory } from "../../bot/memory-data";
import { cleanupBotSummaries } from "../../bot/summaries-data";
import { cleanupBotOutbox } from "../../bot/outbox-data";

const DAY_MS = 86_400_000;
// Well past the five-minute webhook tolerance, so a replay row always outlives the timestamp it guards.
const WEBHOOK_REPLAY_KEEP_MS = 2 * 60 * 60 * 1000;
// Retention for the audit trail. Owner decision: change here and in the design notes together.
export const AUDIT_RETENTION_DAYS = 365;

// One failing sweep must not skip the others, so each runs on its own. A run with a failure then throws. The runner keeps only the
// Error name (see runner.ts), so the name carries the failed step names (fixed words, never an error message); the counts of a
// failed run are not stored.
type Step = { name: string; run: () => Promise<number> };

function stepsFailed(failed: readonly string[]): Error {
  const error = new Error("cleanup steps failed");
  error.name = `CleanupFailed:${failed.join(",")}`;
  return error;
}

async function runSteps(steps: readonly Step[]): Promise<Record<string, number>> {
  const summary: Record<string, number> = {};
  const failed: string[] = [];
  for (const step of steps) {
    try { summary[step.name] = await step.run(); }
    catch { failed.push(step.name); }
  }
  if (failed.length) throw stepsFailed(failed);
  return summary;
}

// The sweeps the job runs. The default is the real database and the real cleanups; a test passes its own so it never has to replace
// these modules for the whole test process (Bun's module mocks outlive the file that sets them).
export type SessionCleanupDeps = {
  db: () => {
    webhookReplay: { deleteMany(args: { where: { seenAt: { lt: Date } } }): Promise<{ count: number }> };
    auditEvent: { deleteMany(args: { where: { createdAt: { lt: Date } } }): Promise<{ count: number }> };
  };
  purgeExpiredSessions: (now: Date) => Promise<number>;
  cleanupOldNotifications: (now: Date) => Promise<number>;
  cleanupBotQa: (now: Date) => Promise<number>;
  cleanupBotMemory: (now: Date) => Promise<number>;
  cleanupBotSummaries: (now: Date) => Promise<number>;
  cleanupBotOutbox: (now: Date) => Promise<number>;
};

const defaultDeps: SessionCleanupDeps = {
  db,
  purgeExpiredSessions,
  cleanupOldNotifications,
  cleanupBotQa,
  cleanupBotMemory,
  cleanupBotSummaries,
  cleanupBotOutbox,
};

export async function runSessionCleanup(now: Date, deps: SessionCleanupDeps = defaultDeps): Promise<JobSummary> {
  const prisma = deps.db();
  return runSteps([
    { name: "removed", run: () => deps.purgeExpiredSessions(now) },
    { name: "webhookReplays", run: async () => (await prisma.webhookReplay.deleteMany({ where: { seenAt: { lt: new Date(now.getTime() - WEBHOOK_REPLAY_KEEP_MS) } } })).count },
    { name: "notifications", run: () => deps.cleanupOldNotifications(now) },
    { name: "auditEvents", run: async () => (await prisma.auditEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - AUDIT_RETENTION_DAYS * DAY_MS) } } })).count },
    { name: "botQa", run: () => deps.cleanupBotQa(now) },
    { name: "botMemory", run: () => deps.cleanupBotMemory(now) },
    { name: "botSummaries", run: () => deps.cleanupBotSummaries(now) },
    { name: "botOutbox", run: () => deps.cleanupBotOutbox(now) },
  ]);
}
