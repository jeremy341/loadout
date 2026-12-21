// The channel tone notes (BotStyleNote, one row with id "channel"), the style opt-outs (BotStyleOptOut) and the daily channel
// summaries (BotChannelSummary). The rules match the site's: notes and bullets are scrubbed and capped before they are stored (notes at
// most 1500 characters; 1 to 10 bullets of at most 300), a summary is one row per channel and Berlin day that a write replaces, and the
// admin-only clear and delete are audited in the same transaction. The site's session-cleanup job removes a summary 60 days after its day.
// API: noteStore(db, admins, now).
import { SiteError, type SiteClient } from "../types";
import { scrubQuestion } from "../modules/docs/scrub";
import { writeAudit } from "./audit";
import type { Db } from "./db";
import { TEXT_ARRAY_FROM_PARAM, clipChars, iso, isoParam, newId, textArrayOf, textArrayParam } from "./sql";
import { requireAdmin } from "./staff";

const STYLE_ROW_ID = "channel";
const STYLE_NOTES_MAX = 1500;
const SUMMARY_BULLETS_MAX = 10;
const SUMMARY_BULLET_MAX = 300;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function storedText(raw: string, max: number): string {
  return clipChars(scrubQuestion(raw), max);
}

// A real calendar day as YYYY-MM-DD: 2026-02-31 parses to another day, so it is refused.
function isRealDay(day: string): boolean {
  const time = Date.parse(`${day}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day;
}

function checkDay(day: string): void {
  if (!DAY.test(day) || !isRealDay(day)) throw new SiteError("invalid_request", 400);
}

type NoteMethods = Pick<SiteClient, "style" | "setStyle" | "clearStyle" | "styleOptOuts" | "setStyleOptOut" | "summary" | "putSummary" | "deleteSummaries">;

export function noteStore(db: Db, admins: readonly string[], now: () => Date): NoteMethods {
  return {
    async style() {
      const rows = await db.query<{ notes: string | null; updatedAt: string }>(
        `SELECT "notes", ${iso(`"updatedAt"`)} AS "updatedAt" FROM "BotStyleNote" WHERE "id" = $1`,
        [STYLE_ROW_ID],
      );
      const row = rows[0];
      return row ? { notes: row.notes, updatedAt: row.updatedAt } : { notes: null, updatedAt: null };
    },

    async setStyle(raw) {
      const notes = raw.trim();
      if (notes === "" || Array.from(notes).length > STYLE_NOTES_MAX) throw new SiteError("invalid_request", 400);
      await db.query(
        `INSERT INTO "BotStyleNote" ("id", "notes", "updatedAt") VALUES ($1, $2, $3::timestamp)
         ON CONFLICT ("id") DO UPDATE SET "notes" = EXCLUDED."notes", "updatedAt" = EXCLUDED."updatedAt"`,
        [STYLE_ROW_ID, storedText(notes, STYLE_NOTES_MAX), isoParam(now())],
      );
    },

    async clearStyle(adminSlackId) {
      requireAdmin(admins, adminSlackId);
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO "BotStyleNote" ("id", "notes", "updatedAt") VALUES ($1, NULL, $2::timestamp)
           ON CONFLICT ("id") DO UPDATE SET "notes" = NULL, "updatedAt" = EXCLUDED."updatedAt"`,
          [STYLE_ROW_ID, isoParam(now())],
        );
        await writeAudit(tx, { actorId: `slack:${adminSlackId}`, action: "bot.style.clear", targetType: "bot_style", targetId: STYLE_ROW_ID, reason: "Channel tone notes cleared by an admin in Slack" }, now());
      });
    },

    async styleOptOuts() {
      const rows = await db.query<{ slackId: string }>(`SELECT "slackId" FROM "BotStyleOptOut" ORDER BY "createdAt" ASC`);
      return rows.map((row) => row.slackId);
    },

    async setStyleOptOut(slackId, optedOut) {
      if (optedOut) {
        await db.query(`INSERT INTO "BotStyleOptOut" ("slackId", "createdAt") VALUES ($1, $2::timestamp) ON CONFLICT ("slackId") DO NOTHING`, [slackId, isoParam(now())]);
      } else {
        await db.query(`DELETE FROM "BotStyleOptOut" WHERE "slackId" = $1`, [slackId]);
      }
    },

    async summary(channelId, day) {
      checkDay(day);
      const rows = await db.query<{ bullets: string; createdAt: string }>(
        `SELECT to_jsonb("bullets")::text AS "bullets", ${iso(`"createdAt"`)} AS "createdAt" FROM "BotChannelSummary" WHERE "channelId" = $1 AND "day" = $2::date`,
        [channelId, day],
      );
      const row = rows[0];
      return row ? { bullets: textArrayOf(row.bullets), createdAt: row.createdAt } : null;
    },

    async putSummary(channelId, day, raw) {
      checkDay(day);
      const bullets = raw.map((bullet) => bullet.trim());
      const bad = bullets.length < 1 || bullets.length > SUMMARY_BULLETS_MAX || bullets.some((b) => b === "" || Array.from(b).length > SUMMARY_BULLET_MAX);
      if (bad) throw new SiteError("invalid_request", 400);
      await db.query(
        `INSERT INTO "BotChannelSummary" ("id", "channelId", "day", "bullets", "createdAt") VALUES ($1, $2, $3::date, ${TEXT_ARRAY_FROM_PARAM(4)}, $5::timestamp)
         ON CONFLICT ("channelId", "day") DO UPDATE SET "bullets" = EXCLUDED."bullets", "createdAt" = EXCLUDED."createdAt"`,
        [newId(), channelId, day, textArrayParam(bullets.map((b) => storedText(b, SUMMARY_BULLET_MAX))), isoParam(now())],
      );
    },

    async deleteSummaries(adminSlackId, channelId, day) {
      requireAdmin(admins, adminSlackId);
      if (day !== undefined) checkDay(day);
      return db.transaction(async (tx) => {
        const removed = day === undefined
          ? await tx.query(`DELETE FROM "BotChannelSummary" WHERE "channelId" = $1 RETURNING "id"`, [channelId])
          : await tx.query(`DELETE FROM "BotChannelSummary" WHERE "channelId" = $1 AND "day" = $2::date RETURNING "id"`, [channelId, day]);
        await writeAudit(tx, { actorId: `slack:${adminSlackId}`, action: "bot.summary.delete", targetType: "slack_channel", targetId: channelId, reason: "Channel summary deleted by an admin in Slack" }, now());
        return { removed: removed.length };
      });
    },
  };
}
