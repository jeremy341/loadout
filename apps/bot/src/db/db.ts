// The bot's own connection to Postgres (DATABASE_URL). The bot reads and writes its tables directly, the way the site does, instead of
// going through the site's HTTP routes. The schema is owned by the site's Prisma migrations (apps/landing/prisma); the bot never
// creates or alters a table. See store.ts for the tables and their rules.
// API: createPostgres(url, opts?) -> Db, the small surface the store needs. Every value is bound as a parameter ($1, $2, ...).
//      advisoryLock(db, key) takes a transaction-scoped lock keyed by hashtext(key), the same keys the site uses.
import { SQL } from "bun";

export type Row = Record<string, unknown>;

export interface Db {
  // One statement with bound parameters. Resolves to the rows (an empty list for a statement that returns none).
  query<T extends Row = Row>(text: string, params?: readonly unknown[]): Promise<T[]>;
  // Runs fn inside one transaction. A thrown error rolls it back and is rethrown.
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

type Runner = { unsafe(text: string, values?: unknown[]): PromiseLike<unknown> };

function wrap(runner: Runner, begin: (<T>(fn: (tx: Db) => Promise<T>) => Promise<T>) | null, close: () => Promise<void>): Db {
  const db: Db = {
    async query<T extends Row = Row>(text: string, params: readonly unknown[] = []) {
      const rows = (await runner.unsafe(text, [...params])) as unknown;
      return (Array.isArray(rows) ? [...rows] : []) as T[];
    },
    transaction(fn) {
      // A nested transaction runs in the one already open.
      return begin ? begin(fn) : fn(db);
    },
    close,
  };
  return db;
}

export type PostgresOptions = { max?: number; idleTimeoutSec?: number; connectionTimeoutSec?: number };

export function createPostgres(url: string, opts: PostgresOptions = {}): Db {
  const sql = new SQL({
    url,
    max: opts.max ?? 5,
    idleTimeout: opts.idleTimeoutSec ?? 30,
    connectionTimeout: opts.connectionTimeoutSec ?? 10,
  });
  const begin = <T>(fn: (tx: Db) => Promise<T>): Promise<T> =>
    sql.begin(async (tx) => fn(wrap(tx as unknown as Runner, null, async () => undefined))) as Promise<T>;
  return wrap(sql as unknown as Runner, begin, async () => {
    await sql.close({ timeout: 5 });
  });
}

// The site serialises the same writes with pg_advisory_xact_lock(hashtext(key)); the bot uses the same keys so the two never race.
export async function advisoryLock(tx: Db, key: string): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
}
