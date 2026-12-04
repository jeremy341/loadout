import { db as pg } from "./pgCompat.js";
import { BRAND } from "../config.js";

/**
 * Every table Hannes touches must carry its prefix (SPEC §7.1). Hannes may be
 * pointed at the shared LOADOUT database, which already holds `Ticket`,
 * `TicketMessage`, `BotQaCache`, `BotJob`, `BotOutbox` and `Person`. Those are
 * another application's tables: reading one would be a data leak, writing one
 * would be corruption.
 *
 * Enforcing the prefix here turns "someone typed the wrong table name" into an
 * immediate, loud failure instead of a silent cross-app write.
 */
export function assertOwnTable(table: string): string {
  if (!table.startsWith(BRAND.tablePrefix)) {
    throw new Error(
      `refusing to touch "${table}": Hannes only reads and writes tables prefixed "${BRAND.tablePrefix}"`,
    );
  }
  return table;
}

export function db() {
  return {
    from<T = any>(table: string) {
      return pg.from<T>(assertOwnTable(table));
    },
  };
}

/**
 * Whether a database is configured at all.
 *
 * SPEC §1.9: the memory layer must run from an in-process store when
 * `DATABASE_URL` is absent, so a reviewer can boot the bot against a Slack
 * workspace with no database and nothing throws on the first reply. Every
 * persistent module checks this instead of wrapping calls in try/catch and
 * hoping the error message was the missing-URL one.
 */
export function dbEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.DATABASE_URL ?? "").trim());
}

/**
 * Slack timestamps must be strings. If a column ever returns one as a number,
 * buttons get a numeric `value` (`invalid_blocks`) and `thread_ts` becomes a
 * float Slack cannot match. Coerce at every read.
 */
export function tsStr(v: unknown): string | null {
  return v == null ? null : String(v);
}

export { sql } from "./pgCompat.js";
export type { PgResult, PgError } from "./pgCompat.js";
