// Reminders, countdowns and timed polls that must run later (the BotJob table), so they survive a restart.
// The rules match the site's: at most 20 reminders, 5 countdowns and 5 polls waiting per person, counted and inserted under one
// advisory lock per (person, kind); a job runs between 1 second and 24 hours ahead; its payload is a JSON object of at most 2000
// characters. A full quota is SiteError("limit", 409), and a bad time or payload is invalid_request.
// API: JOB_MAX_PENDING, jobStore(db, now).
import { SiteError, type JobKind, type JobRow, type SiteClient } from "../types";
import { advisoryLock, type Db, type Row } from "./db";
import { iso, isoParam, newId } from "./sql";

export const JOB_MAX_PENDING: Record<JobKind, number> = { reminder: 20, countdown: 5, poll: 5 };
const RUN_AT_MIN_MS = 1000;
const RUN_AT_MAX_MS = 86_400_000;
const PAYLOAD_MAX_CHARS = 2000;
const PENDING_LIST_MAX = 1000;

type JobRecord = Row & { id: string; kind: string; ownerSlackId: string; runAt: string; payload: string };

const JOB_COLUMNS = `"id", "kind", "ownerSlackId", ${iso(`"runAt"`)} AS "runAt", "payload"::text AS "payload"`;

function toJob(row: JobRecord): JobRow {
  return { id: row.id, kind: row.kind as JobKind, ownerSlackId: row.ownerSlackId, runAt: row.runAt, payload: JSON.parse(row.payload) as Record<string, unknown> };
}

function inWindow(runAt: string, now: Date): boolean {
  const ahead = Date.parse(runAt) - now.getTime();
  return ahead >= RUN_AT_MIN_MS && ahead <= RUN_AT_MAX_MS;
}

// A plain JSON object (not null, an array or a primitive) of at most PAYLOAD_MAX_CHARS once encoded.
function isSmallObject(payload: unknown): boolean {
  if (Object.prototype.toString.call(payload) !== "[object Object]") return false;
  return JSON.stringify(payload).length <= PAYLOAD_MAX_CHARS;
}

function checkJob(input: { runAt: string; payload: Record<string, unknown> }, now: Date): void {
  if (!inWindow(input.runAt, now) || !isSmallObject(input.payload)) throw new SiteError("invalid_request", 400);
}

export function jobStore(db: Db, now: () => Date): Pick<SiteClient, "listJobs" | "createJob" | "finishJob" | "countJobs"> {
  return {
    async listJobs() {
      const rows = await db.query<JobRecord>(`SELECT ${JOB_COLUMNS} FROM "BotJob" WHERE "doneAt" IS NULL ORDER BY "runAt" ASC LIMIT ${PENDING_LIST_MAX}`);
      return rows.map(toJob);
    },

    async countJobs(ownerSlackId, kind) {
      const rows = await db.query<{ count: number }>(
        `SELECT count(*)::int AS "count" FROM "BotJob" WHERE "ownerSlackId" = $1 AND "kind" = $2 AND "doneAt" IS NULL`,
        [ownerSlackId, kind],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async createJob(input) {
      const at = now();
      checkJob(input, at);
      return db.transaction(async (tx) => {
        await advisoryLock(tx, `bot-job:${input.ownerSlackId}:${input.kind}`);
        const counted = await tx.query<{ count: number }>(
          `SELECT count(*)::int AS "count" FROM "BotJob" WHERE "ownerSlackId" = $1 AND "kind" = $2 AND "doneAt" IS NULL`,
          [input.ownerSlackId, input.kind],
        );
        if (Number(counted[0]?.count ?? 0) >= JOB_MAX_PENDING[input.kind]) throw new SiteError("limit", 409);
        const rows = await tx.query<JobRecord>(
          `INSERT INTO "BotJob" ("id", "kind", "ownerSlackId", "runAt", "payload", "createdAt")
           VALUES ($1, $2, $3, $4::timestamp, $5::text::jsonb, $6::timestamp) RETURNING ${JOB_COLUMNS}`,
          [newId(), input.kind, input.ownerSlackId, isoParam(new Date(Date.parse(input.runAt))), JSON.stringify(input.payload), isoParam(at)],
        );
        return toJob(rows[0]!);
      });
    },

    // Marks the job done; a cancel is the same call. An unknown id is not_found.
    async finishJob(id) {
      const rows = await db.query(
        `UPDATE "BotJob" SET "doneAt" = COALESCE("doneAt", $2::timestamp) WHERE "id" = $1 RETURNING "id"`,
        [id, isoParam(now())],
      );
      if (rows.length === 0) throw new SiteError("not_found", 404);
    },
  };
}
