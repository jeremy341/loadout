// What the bot remembers about a person (BotMemoryFact) and whether it may (BotMemoryConsent).
// Learning is on for everyone who has not said "memory off": no consent row means on, and a row with optedIn false means off. Turning
// it off deletes every stored fact in the same transaction. Every write for one person takes the same advisory lock the site's account
// erasure takes ("bot-memory:<slackId>"), so an erasure and a new fact can never interleave.
// A stored fact is scrubbed with the same explicit privacy scrub the site runs (names, handles, links, ages, schools and the like), cut to
// 300 characters, and kept at most 100 per person (the oldest goes first). A repeated fact refreshes its updatedAt instead of adding a row.
// The site's session-cleanup job deletes a fact 180 days after it was last updated.
// API: MEMORY_FACTS_MAX, MEMORY_FACT_MAX, memoryStore(db, now).
import { SiteError, type MemoryFact, type SiteClient } from "../types";
import { scrubQuestion } from "../modules/docs/scrub";
import { writeAudit } from "./audit";
import { advisoryLock, type Db, type Row } from "./db";
import { clipChars, iso, isoParam, newId } from "./sql";

export const MEMORY_FACTS_MAX = 100;
export const MEMORY_FACT_MAX = 300;
const REASON_MAX = 200;

const personLock = (slackId: string) => `bot-memory:${slackId}`;

type FactRecord = Row & MemoryFact;

const FACT_COLUMNS = `"id", "text", "sourceTs", ${iso(`"createdAt"`)} AS "createdAt", ${iso(`"updatedAt"`)} AS "updatedAt"`;

// What is kept of a fact: the explicit scrub, then the length cap. Blank after the scrub means nothing is kept.
export function storedFactText(raw: string): string {
  return clipChars(scrubQuestion(raw).replace(/\s+/g, " ").trim(), MEMORY_FACT_MAX).trim();
}

// Communication-style notes are kept as ordinary facts with this lead, so every way a fact is shown, kept for 180 days or deleted
// (memory off, memory delete, an admin purge, account erasure) covers them too.
export const TRAIT_LEAD = "Communication style: ";
export const TRAITS_MAX = 3;

const isReason = (why: string): boolean => why !== "" && Array.from(why).length <= REASON_MAX;

async function learning(db: Db, slackId: string): Promise<boolean> {
  const rows = await db.query<{ optedIn: boolean }>(`SELECT "optedIn" FROM "BotMemoryConsent" WHERE "slackId" = $1`, [slackId]);
  return rows[0] ? Boolean(rows[0].optedIn) : true;
}

type MemoryMethods = Pick<SiteClient, "memory" | "setMemoryConsent" | "forgetMemory" | "rememberFacts" | "rememberTraits">;

export function memoryStore(db: Db, now: () => Date): MemoryMethods {
  return {
    // Someone reading another person's memory must give a reason, and the read is audited with it (never the facts).
    async memory(slackId, viewerSlackId, reason) {
      const other = viewerSlackId !== slackId;
      const why = (reason ?? "").trim();
      if (other && !isReason(why)) throw new SiteError("invalid_request", 400);
      const facts = await db.query<FactRecord>(`SELECT ${FACT_COLUMNS} FROM "BotMemoryFact" WHERE "slackId" = $1 ORDER BY "createdAt" ASC`, [slackId]);
      if (other) {
        await writeAudit(db, { actorId: `slack:${viewerSlackId}`, action: "bot.memory.view", targetType: "slack_user", targetId: slackId, reason: why }, now());
      }
      return { optedIn: await learning(db, slackId), facts: facts.map((fact) => ({ ...fact })) };
    },

    async setMemoryConsent(slackId, optedIn) {
      await db.transaction(async (tx) => {
        await advisoryLock(tx, personLock(slackId));
        await tx.query(
          `INSERT INTO "BotMemoryConsent" ("slackId", "optedIn", "updatedAt") VALUES ($1, $2, $3::timestamp)
           ON CONFLICT ("slackId") DO UPDATE SET "optedIn" = EXCLUDED."optedIn", "updatedAt" = EXCLUDED."updatedAt"`,
          [slackId, optedIn, isoParam(now())],
        );
        if (!optedIn) await tx.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1`, [slackId]);
      });
    },

    async forgetMemory(slackId, id) {
      const rows = id === undefined
        ? await db.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1 RETURNING "id"`, [slackId])
        : await db.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1 AND "id" = $2 RETURNING "id"`, [slackId, id]);
      return { removed: rows.length };
    },

    // Stores what the bot learned from one message. Nothing is stored for a person who turned memory off.
    async rememberFacts(slackId, facts) {
      return db.transaction(async (tx) => {
        await advisoryLock(tx, personLock(slackId));
        if (!(await learning(tx, slackId))) return { stored: 0 };
        const at = isoParam(now());
        let stored = 0;
        for (const fact of facts) {
          const text = storedFactText(fact.text);
          if (text === "") continue;
          const same = await tx.query(
            `UPDATE "BotMemoryFact" SET "updatedAt" = $3::timestamp WHERE "slackId" = $1 AND lower("text") = lower($2) RETURNING "id"`,
            [slackId, text, at],
          );
          if (same.length === 0) {
            await tx.query(
              `INSERT INTO "BotMemoryFact" ("id", "slackId", "text", "sourceTs", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5::timestamp, $5::timestamp)`,
              [newId(), slackId, text, fact.sourceTs, at],
            );
          }
          stored += 1;
        }
        // The newest 100 stay; anything older goes.
        await tx.query(
          `DELETE FROM "BotMemoryFact" WHERE "slackId" = $1 AND "id" NOT IN (
             SELECT "id" FROM "BotMemoryFact" WHERE "slackId" = $1 ORDER BY "createdAt" DESC, "id" DESC LIMIT ${MEMORY_FACTS_MAX})`,
          [slackId],
        );
        return { stored };
      });
    },

    async rememberTraits(slackId, traits, sourceTs) {
      return db.transaction(async (tx) => {
        await advisoryLock(tx, personLock(slackId));
        if (!(await learning(tx, slackId))) return { stored: 0 };
        const kept = [...new Set(traits.map((t) => storedFactText(t).toLowerCase()).filter((t) => t !== ""))].slice(0, TRAITS_MAX);
        if (kept.length === 0) return { stored: 0 };
        await tx.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1 AND "text" LIKE $2`, [slackId, `${TRAIT_LEAD}%`]);
        const at = isoParam(now());
        for (const trait of kept) {
          await tx.query(
            `INSERT INTO "BotMemoryFact" ("id", "slackId", "text", "sourceTs", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5::timestamp, $5::timestamp)`,
            [newId(), slackId, `${TRAIT_LEAD}${trait}`, sourceTs, at],
          );
        }
        return { stored: kept.length };
      });
    },
  };
}
