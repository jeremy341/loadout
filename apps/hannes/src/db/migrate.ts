// Sequential raw-SQL migration runner (SPEC §7.2).
//
//   bun run db:migrate            apply everything not yet applied
//   bun run db:migrate --status   list applied / pending
//   bun run db:migrate --yes      required to touch a production database
//
// Rules: files apply in filename order, each inside its own transaction, and
// an applied migration is never renumbered or edited. Re-running is safe.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations");
const TABLE = "hannes_schema_migrations";

export interface MigrationFile {
  filename: string;
  sql: string;
}

export function listMigrations(dir = MIGRATIONS_DIR): MigrationFile[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((filename) => ({ filename, sql: readFileSync(join(dir, filename), "utf8") }));
}

/**
 * Split a script into statements. Drops `--` line comments first so a semicolon
 * in a comment cannot cut a statement in half. No dollar-quoting or embedded
 * languages appears in these files; if one ever does, this needs revisiting
 * rather than a quiet wrong split.
 */
export function splitStatements(sql: string): string[] {
  const lines = sql
    .split(/\r?\n/)
    .map((l) => (l.trimStart().startsWith("--") ? "" : stripTrailingComment(l)))
    .join("\n");

  const out: string[] = [];
  let cur = "";
  let quoted: '"' | "'" | null = null;
  for (let i = 0; i < lines.length; i++) {
    const ch = lines[i];
    if (quoted) {
      cur += ch;
      if (ch === quoted && lines[i - 1] !== "\\") quoted = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quoted = ch;
      cur += ch;
      continue;
    }
    if (ch === ";") {
      const stmt = cur.trim();
      if (stmt) out.push(stmt);
      cur = "";
      continue;
    }
    cur += ch;
  }
  const tail = cur.trim();
  if (tail) out.push(tail);
  return out;
}

function stripTrailingComment(line: string): string {
  let quoted: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === quoted && line[i - 1] !== "\\") quoted = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quoted = c;
      continue;
    }
    if (c === "-" && line[i + 1] === "-") return line.slice(0, i);
  }
  return line;
}

export async function appliedFilenames(url: string): Promise<Set<string>> {
  const sql = postgres(url, { max: 2, onnotice: () => {} });
  try {
    await sql.unsafe(
      `create table if not exists ${TABLE} (filename text primary key, applied_at timestamptz not null default now())`,
    );
    const rows = (await sql.unsafe(`select filename from ${TABLE}`)) as unknown as { filename: string }[];
    return new Set(rows.map((r) => r.filename));
  } finally {
    await sql.end();
  }
}

export interface MigrateResult {
  applied: string[];
  skipped: string[];
  errors: { filename: string; message: string }[];
}

export async function migrate(url: string, opts: { dryRun?: boolean } = {}): Promise<MigrateResult> {
  const files = listMigrations();
  const done = await appliedFilenames(url);
  const result: MigrateResult = { applied: [], skipped: [], errors: [] };

  const sql = postgres(url, { max: 4, onnotice: () => {} });
  try {
    for (const file of files) {
      if (done.has(file.filename)) {
        result.skipped.push(file.filename);
        continue;
      }
      if (opts.dryRun) {
        result.applied.push(file.filename + " (pending)");
        continue;
      }
      const statements = splitStatements(file.sql);
      try {
        await sql.begin(async (tx) => {
          for (const stmt of statements) await tx.unsafe(stmt);
          await tx.unsafe(`insert into ${TABLE} (filename) values ($1) on conflict do nothing`, [file.filename]);
        });
        result.applied.push(file.filename);
      } catch (e) {
        result.errors.push({ filename: file.filename, message: (e as Error).message });
        break; // never apply 0005 on top of a failed 0004
      }
    }
  } finally {
    await sql.end();
  }
  return result;
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL must be set");
    process.exit(1);
  }
  const args = process.argv.slice(2);
  if (args.includes("--status")) {
    const done = await appliedFilenames(url);
    for (const f of listMigrations()) console.log(`${done.has(f.filename) ? "✓" : "·"} ${f.filename}`);
    process.exit(0);
  }
  if (process.env.NODE_ENV === "production" && !args.includes("--yes")) {
    console.error("refusing to migrate a production database without --yes");
    process.exit(1);
  }
  const r = await migrate(url, { dryRun: args.includes("--dry-run") });
  for (const f of r.applied) console.log(`applied ${f}`);
  for (const e of r.errors) console.error(`FAILED ${e.filename}: ${e.message}`);
  process.exit(r.errors.length ? 1 : 0);
}
