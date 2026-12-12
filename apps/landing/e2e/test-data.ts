import { Client } from "pg";

// Test-created projects are disposable fixtures. Remove their linked ledger rows and project graph even when a browser assertion
// fails before the UI cleanup path runs; the titles are generated per test and the owner is the local builder account.
export async function removeOwnedTestProjects(titles: readonly string[]): Promise<void> {
  if (!titles.length) return;

  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    const owner = await database.query<{ id: string }>(
      'SELECT "id" FROM "Person" WHERE "email" = $1 LIMIT 1',
      ["builder@loadout.test"],
    );
    if (!owner.rows[0]) throw new Error("The local builder test account is missing.");

    const projects = await database.query<{ id: string }>(
      'SELECT "id" FROM "Project" WHERE "ownerId" = $1 AND "title" = ANY($2::text[])',
      [owner.rows[0].id, [...titles]],
    );
    const projectIds = projects.rows.map(({ id }) => id);
    if (!projectIds.length) return;

    await database.query('DELETE FROM "LedgerEntry" WHERE "projectId" = ANY($1::text[])', [projectIds]);
    const deleted = await database.query('DELETE FROM "Project" WHERE "id" = ANY($1::text[]) RETURNING "id"', [projectIds]);
    if (deleted.rowCount !== projectIds.length) {
      throw new Error(`Removed ${deleted.rowCount ?? 0} of ${projectIds.length} test projects.`);
    }
  } finally {
    await database.end();
  }
}

export async function removeTestBanProposals(reasons: readonly string[]): Promise<void> {
  if (!reasons.length) return;

  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query(
      'DELETE FROM "BanProposal" WHERE "proposedById" = (SELECT "id" FROM "Person" WHERE "email" = $1) AND "reason" = ANY($2::text[])',
      ["staff@loadout.test", [...reasons]],
    );
  } finally {
    await database.end();
  }
}
