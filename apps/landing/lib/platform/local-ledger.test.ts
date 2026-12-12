import { beforeEach, describe, expect, mock, test } from "bun:test";
import { SEED_LEDGER, seedLocalLedger } from "./local-ledger";

const testEnv: Record<string, string | undefined> = process.env;

type SeedRow = { id: string; personId: string; amountOre: number; status: string; reason: string; kind: string; createdAt?: Date; confirmedAt?: Date | null };

// The client is passed in, so no module mock of ./db is needed. A mock.module would stay registered for every test file that runs
// after this one in the same bun test process (session.test.ts then got this fake instead of the real client).
const ledgerRows = new Map<string, SeedRow>();
const fakeClient = {
  person: { findUnique: mock(async () => ({ id: "local-builder" })) },
  project: { findUnique: mock(async () => null) },
  ledgerEntry: {
    upsert: mock(async ({ where, create, update }: { where: { id: string }; create: SeedRow; update: Partial<SeedRow> }) => {
      const current = ledgerRows.get(where.id);
      const next = current ? { ...current, ...update } : create;
      ledgerRows.set(where.id, next);
      return next;
    }),
    createMany: mock(async ({ data }: { data: SeedRow[] }) => {
      let count = 0;
      for (const row of data) {
        if (ledgerRows.has(row.id)) continue;
        ledgerRows.set(row.id, row);
        count += 1;
      }
      return { count };
    }),
  },
  journalEntry: { upsert: mock(async () => ({})) },
};

async function seedWithLocalAccountsEnabled() {
  const previousFlag = process.env.LOADOUT_LOCAL_TEST_ACCOUNTS;
  const previousNodeEnv = testEnv.NODE_ENV;
  process.env.LOADOUT_LOCAL_TEST_ACCOUNTS = "true";
  testEnv.NODE_ENV = "test";
  try {
    return await seedLocalLedger(fakeClient as unknown as Parameters<typeof seedLocalLedger>[0]);
  } finally {
    if (previousFlag === undefined) delete process.env.LOADOUT_LOCAL_TEST_ACCOUNTS;
    else process.env.LOADOUT_LOCAL_TEST_ACCOUNTS = previousFlag;
    if (previousNodeEnv === undefined) delete testEnv.NODE_ENV;
    else testEnv.NODE_ENV = previousNodeEnv;
  }
}

beforeEach(() => {
  ledgerRows.clear();
  fakeClient.ledgerEntry.upsert.mockClear();
  fakeClient.ledgerEntry.createMany.mockClear();
});

describe("local ledger seeding", () => {
  test("a rerun preserves existing ledger rows and inserts only missing seed entries", async () => {
    const existing: SeedRow = {
      id: "seed-ledger-1",
      personId: "local-builder",
      amountOre: 7,
      status: "confirmed",
      reason: "Preserved history",
      kind: "dev_seed",
    };
    ledgerRows.set(existing.id, existing);

    await seedWithLocalAccountsEnabled();

    expect(ledgerRows.get(existing.id)).toEqual(existing);
    expect(ledgerRows.size).toBe(SEED_LEDGER.length);
    expect(fakeClient.ledgerEntry.createMany).toHaveBeenCalledTimes(1);
    expect(fakeClient.ledgerEntry.upsert).not.toHaveBeenCalled();
  });
});
