import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { getDocs } from "@/app/docs/docs-source";
import { databaseConfigured, db } from "@/lib/platform/db";
import { createReadinessResponse, migrationsApplied } from "@/lib/platform/readiness";

export const dynamic = "force-dynamic";

function releaseMigrations(): string[] {
  const directory = resolve(process.cwd(), "prisma/migrations");
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(directory, entry.name, "migration.sql")))
    .map((entry) => entry.name)
    .sort();
}

async function databaseAnswers(): Promise<boolean> {
  if (!databaseConfigured()) return false;
  try {
    await db().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

async function migrationsAreApplied(): Promise<boolean> {
  if (!databaseConfigured()) return false;
  try {
    const expected = releaseMigrations();
    const rows = await db().$queryRaw<Array<{ migration_name: string }>>`
      SELECT "migration_name"
      FROM "_prisma_migrations"
      WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL
    `;
    return migrationsApplied(expected, rows.map((row) => row.migration_name));
  } catch {
    return false;
  }
}

function docsLoad(): boolean {
  try {
    return getDocs().length > 0;
  } catch {
    return false;
  }
}

export async function GET(): Promise<Response> {
  const database = await databaseAnswers();
  const migrations = database ? await migrationsAreApplied() : false;
  return createReadinessResponse({ database, migrations, docs: docsLoad() });
}
