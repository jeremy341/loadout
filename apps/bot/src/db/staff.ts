// The helper list (BotHelper), the community facts (BotFact) and the admin gate the admin-only writes share.
// The admins are the bot's own ADMIN_SLACK_IDS: with the bot writing its tables itself there is one list, not a second copy on the site.
// An empty list refuses every admin write as admin_list_not_configured (503), and anyone not on it as forbidden (403), before anything is
// read or written. Successful helper and fact changes are audited in the same transaction, as the site did.
// API: requireAdmin(admins, slackId), staffStore(db, admins, now).
import { SiteError, type SiteClient } from "../types";
import { advisoryLock, type Db } from "./db";
import { writeAudit } from "./audit";
import { iso, isoParam, newId } from "./sql";

export const FACTS_MAX = 50;
export const FACT_TEXT_MAX = 300;
const FACTS_LOCK = "bot-facts";
const PERSON_ID = /^[UW][A-Z0-9]{8,20}$/;

export function requireAdmin(admins: readonly string[], slackId: string): void {
  if (admins.length === 0) throw new SiteError("admin_list_not_configured", 503);
  if (!admins.includes(slackId)) throw new SiteError("forbidden", 403);
}

type StaffMethods = Pick<SiteClient, "listHelpers" | "addHelper" | "removeHelper" | "listServerFacts" | "addServerFact" | "removeServerFact">;

export function staffStore(db: Db, admins: readonly string[], now: () => Date): StaffMethods {
  const helperChange = async (adminSlackId: string, slackId: string, change: "added" | "removed") => {
    requireAdmin(admins, adminSlackId);
    if (!PERSON_ID.test(slackId)) throw new SiteError("invalid_request", 400);
    await db.transaction(async (tx) => {
      if (change === "added") {
        await tx.query(
          `INSERT INTO "BotHelper" ("slackId", "addedBy", "addedAt") VALUES ($1, $2, $3::timestamp) ON CONFLICT ("slackId") DO NOTHING`,
          [slackId, adminSlackId, isoParam(now())],
        );
      } else {
        await tx.query(`DELETE FROM "BotHelper" WHERE "slackId" = $1`, [slackId]);
      }
      await writeAudit(tx, {
        actorId: `slack:${adminSlackId}`,
        action: change === "added" ? "bot.helper.add" : "bot.helper.remove",
        targetType: "bot_helper",
        targetId: slackId,
        reason: `Slack helper list: a helper was ${change} by an admin in Slack`,
      }, now());
    });
  };

  return {
    async listHelpers() {
      const rows = await db.query<{ slackId: string }>(`SELECT "slackId" FROM "BotHelper" ORDER BY "addedAt" ASC`);
      return rows.map((row) => row.slackId);
    },
    addHelper: (adminSlackId, slackId) => helperChange(adminSlackId, slackId, "added"),
    removeHelper: (adminSlackId, slackId) => helperChange(adminSlackId, slackId, "removed"),

    async listServerFacts() {
      return db.query<{ id: string; text: string; createdAt: string }>(
        `SELECT "id", "text", ${iso(`"createdAt"`)} AS "createdAt" FROM "BotFact" ORDER BY "createdAt" ASC`,
      );
    },

    async addServerFact(adminSlackId, raw) {
      requireAdmin(admins, adminSlackId);
      const text = raw.trim();
      if (text === "" || Array.from(text).length > FACT_TEXT_MAX) throw new SiteError("invalid_request", 400);
      return db.transaction(async (tx) => {
        // One lock for every add, so two adds cannot both see 49 facts and both insert.
        await advisoryLock(tx, FACTS_LOCK);
        const counted = await tx.query<{ count: number }>(`SELECT count(*)::int AS "count" FROM "BotFact"`);
        if (Number(counted[0]?.count ?? 0) >= FACTS_MAX) throw new SiteError("facts_full", 409);
        const id = newId();
        await tx.query(`INSERT INTO "BotFact" ("id", "text", "addedBy", "createdAt") VALUES ($1, $2, $3, $4::timestamp)`, [id, text, adminSlackId, isoParam(now())]);
        await writeAudit(tx, { actorId: `slack:${adminSlackId}`, action: "bot.fact.add", targetType: "bot_fact", targetId: id, reason: "Community fact added by an admin in Slack" }, now());
        return { id };
      });
    },

    async removeServerFact(adminSlackId, id) {
      requireAdmin(admins, adminSlackId);
      await db.transaction(async (tx) => {
        const removed = await tx.query(`DELETE FROM "BotFact" WHERE "id" = $1 RETURNING "id"`, [id]);
        if (removed.length === 0) throw new SiteError("not_found", 404);
        await writeAudit(tx, { actorId: `slack:${adminSlackId}`, action: "bot.fact.remove", targetType: "bot_fact", targetId: id, reason: "Community fact removed by an admin in Slack" }, now());
      });
    },
  };
}
