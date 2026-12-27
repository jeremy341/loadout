// Dumps the database with pg_dump before scripts/deploy-nest.sh migrates it: node backup-database.mjs <directory> <release-sha>.
// A host without pg_dump is warned and carries on, as it did before. A pg_dump that fails stops the deploy (exit 1).
// The connection is handed over in PG* variables, so the password is never on a command line, and nothing from it is printed.
// The dumps hold everything the database holds: the directory and files are owner-only, and the newest KEEP are kept,
// none older than MAX_DAYS. Pruning happens only when a new dump is written.
import { spawnSync } from "node:child_process";
import { chmodSync, closeSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const KEEP = 7;
const MAX_DAYS = 30;
const NAME = /^loadout-\d{8}T\d{9}Z-[0-9a-f]+\.dump$/;
// Query settings libpq also knows. Prisma's own (schema, connection_limit, pgbouncer, ...) are left out: pg_dump would refuse them.
const LIBPQ = { sslmode: "PGSSLMODE", sslrootcert: "PGSSLROOTCERT", sslcert: "PGSSLCERT", sslkey: "PGSSLKEY", connect_timeout: "PGCONNECT_TIMEOUT", options: "PGOPTIONS" };

export function pgEnvironment(databaseUrl) {
  const url = new URL(databaseUrl);
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") throw new Error("not a PostgreSQL URL");
  const env = {
    PGHOST: url.searchParams.get("host") || decodeURIComponent(url.hostname).replace(/^\[|\]$/g, ""),
    PGPORT: url.searchParams.get("port") || url.port,
    PGUSER: decodeURIComponent(url.username) || url.searchParams.get("user"),
    PGPASSWORD: decodeURIComponent(url.password) || url.searchParams.get("password"),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
  };
  for (const [param, name] of Object.entries(LIBPQ)) env[name] = url.searchParams.get(param);
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value));
}

// The dumps to delete once `written` is in place: all but the newest KEEP, and any older than MAX_DAYS by the time in its name.
export function staleDumps(names, written, now = new Date()) {
  const cutoff = new Date(now.getTime() - MAX_DAYS * 86_400_000).toISOString().replace(/[-:.]/g, "");
  const dumps = names.filter((name) => NAME.test(name)).sort();
  return dumps.filter((name, i) => name !== written && (i < dumps.length - KEEP || name.slice("loadout-".length, "loadout-".length + cutoff.length) < cutoff));
}

function main(directory, sha) {
  const probe = spawnSync("pg_dump", ["--version"], { stdio: "ignore" });
  if (probe.error?.code === "ENOENT") {
    console.log("Warning: pg_dump is not installed, so no database backup was taken before migrating");
    return 0;
  }
  let connection;
  try {
    connection = pgEnvironment(process.env.DATABASE_URL ?? "");
  } catch {
    console.log("Database backup failed: DATABASE_URL is not a PostgreSQL URL");
    return 1;
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  const file = path.join(directory, `loadout-${new Date().toISOString().replace(/[-:.]/g, "")}-${sha.slice(0, 12)}.dump`);
  const partial = `${file}.partial`;
  closeSync(openSync(partial, "w", 0o600));
  // pg_dump's own messages can carry the host and user name, so they are not passed through.
  const dump = spawnSync("pg_dump", ["--format=custom", "--no-password", "--file", partial], { env: { ...process.env, ...connection }, stdio: "ignore" });
  if (dump.status !== 0 || statSync(partial, { throwIfNoEntry: false })?.size === 0) {
    rmSync(partial, { force: true });
    console.log(`Database backup failed (pg_dump exit ${dump.status ?? "unknown"}). Run pg_dump by hand on the host to see why; a pg_dump older than the server is one cause.`);
    return 1;
  }
  renameSync(partial, file);
  console.log(`Database backed up to ${file}`);
  for (const old of staleDumps(readdirSync(directory), path.basename(file))) rmSync(path.join(directory, old), { force: true });
  return 0;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  process.exit(main(process.argv[2], process.argv[3] ?? "0"));
}
