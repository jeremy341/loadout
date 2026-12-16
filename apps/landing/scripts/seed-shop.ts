import { db } from "../lib/platform/db";
import { seedRefusal } from "../lib/platform/seed-guard";
import { seedShopFromStatic } from "../lib/platform/shop-data";

// Writes the static shop catalog and its stock rows into the database, and queues shop change posts when the bot outbox is configured.
// Safe to re-run: stock and `active` are never reset. Run with: bun run scripts/seed-shop.ts. Refuses any database that is not local
// unless LOADOUT_SEED_ALLOW_HOST and LOADOUT_SEED_DATABASE name it (lib/platform/seed-guard.ts).
const refusal = seedRefusal();
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
const seeded = await seedShopFromStatic();
console.log(`Seeded ${seeded.items} shop items and added ${seeded.stockRows} stock rows.`);
await db().$disconnect();
