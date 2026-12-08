import { Client } from "pg";

// Track pages and the Shop read approved hours from the database; nothing is invented for a builder with none. Browser tests
// that need levels to look at give the builder test account approved projects (Tools 58 H, Systems 14 H, Hardware 2 H, Compute
// none) and remove them afterwards.
const APPROVED_HOURS = [
  ["Tools", 58],
  ["Systems", 14],
  ["Hardware", 2],
] as const;

export async function seedApprovedHours(): Promise<() => Promise<void>> {
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ids = APPROVED_HOURS.map(([track]) => `e2e_hours_${track.toLowerCase()}_${stamp}`);
  const owner = await database.query<{ id: string }>('SELECT "id" FROM "Person" WHERE "email" = $1 LIMIT 1', ["builder@loadout.test"]);
  for (const [index, [track, hours]] of APPROVED_HOURS.entries()) {
    await database.query('INSERT INTO "Project" ("id", "ownerId", "title", "track", "status", "approvedMinutes") VALUES ($1, $2, $3, $4, $5, $6)', [
      ids[index],
      owner.rows[0].id,
      `E2E approved hours ${track}`,
      track,
      "approved",
      hours * 60,
    ]);
  }
  return async () => {
    await database.query('DELETE FROM "Project" WHERE "id" = ANY($1::text[])', [ids]);
    await database.end();
  };
}
