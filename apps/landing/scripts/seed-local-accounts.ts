import { db } from "../lib/platform/db";
import { localTestAccountsEnabled, seedLocalTestAccounts } from "../lib/platform/local-accounts";
import { seedLocalLedger } from "../lib/platform/local-ledger";
import { seedLocalProfiles } from "../lib/platform/local-profiles";
import { seedRefusal } from "../lib/platform/seed-guard";

// Local development only. Refuses to run unless the database is local (lib/platform/seed-guard.ts), the test-account flag is set
// and NODE_ENV is development or test.
const refusal = seedRefusal();
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
if (!localTestAccountsEnabled()) {
  console.error("Set LOADOUT_LOCAL_TEST_ACCOUNTS=true (and not NODE_ENV=production) to seed local test accounts.");
  process.exit(1);
}

const count = await seedLocalTestAccounts();
console.log(`Seeded ${count} local test accounts.`);
const profiles = await seedLocalProfiles();
console.log(`Seeded ${profiles.builders} builders with handles, ${profiles.projects} projects, ${profiles.uses} Toolbelt uses, ${profiles.blocks} block and ${profiles.bookmarks} saved projects.`);
const ledger = await seedLocalLedger();
console.log(`Seeded ${ledger.ledger} sample Ore ledger entries and ${ledger.journal} sample journal entries.`);
await db().$disconnect();
