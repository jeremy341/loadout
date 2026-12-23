import { beforeEach, describe, expect, test, afterAll } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client";
import { seedShopFromStatic } from "./shop-data";
import { SHOP_ITEMS } from "./shop";

// The database client is passed in, so the real seed runs against this in-memory stand-in and no module is replaced.
type Stored = { id: string; name: string; baseOre: number; blurb: string; limited: boolean; active: boolean; priceSetAt?: Date | null };
type OutboxRow = { id: string; kind: string; slackId: string; text: string; href: string | null; dedupeKey: string };

let stored: Stored[] = [];
let outbox: OutboxRow[] = [];
let lock = Promise.resolve();

const tx = {
  shopItem: {
    findMany: async () => stored.map((row) => ({ ...row })),
    upsert: async ({ where, update }: { where: { id: string }; update: Partial<Stored> }) => {
      const row = stored.find((item) => item.id === where.id);
      if (row) Object.assign(row, update);
    },
    updateMany: async () => ({ count: 0 }),
  },
  shopOptionStock: {
    findUnique: async () => ({ stock: 1 }),
    create: async () => ({}),
  },
};

const fake = {
  $transaction: async (fn: (client: unknown) => Promise<unknown>) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    try {
      return await fn({
        ...tx,
        $executeRaw: async (sql: TemplateStringsArray) => {
          expect(sql.join("")).toContain("pg_advisory_xact_lock");
          const previous = lock;
          lock = promise;
          await previous;
        },
      });
    } finally {
      resolve();
    }
  },
  botOutbox: {
    upsert: async ({ where, create }: { where: { dedupeKey: string }; create: Omit<OutboxRow, "id"> }) => {
      const existing = outbox.find((row) => row.dedupeKey === where.dedupeKey);
      if (existing) return { id: existing.id };
      const row: OutboxRow = { id: `o${outbox.length + 1}`, ...create };
      outbox.push(row);
      return { id: row.id };
    },
  },
};

const client = fake as unknown as PrismaClient;
const originalEnv = { posts: process.env.LOADOUT_SHOP_POSTS, channel: process.env.LOADOUT_SHOP_CHANNEL_ID };

// A stored copy of the catalog, as the last seed left it.
const catalogRows = (): Stored[] => SHOP_ITEMS.map((item) => ({ id: item.id, name: item.name, baseOre: item.baseOre, blurb: item.blurb, limited: Boolean(item.limited), active: true }));

beforeEach(() => {
  process.env.LOADOUT_SHOP_POSTS = "on";
  process.env.LOADOUT_SHOP_CHANNEL_ID = "C0123456789";
  stored = [];
  outbox = [];
});

afterAll(() => {
  if (originalEnv.posts === undefined) delete process.env.LOADOUT_SHOP_POSTS;
  else process.env.LOADOUT_SHOP_POSTS = originalEnv.posts;
  if (originalEnv.channel === undefined) delete process.env.LOADOUT_SHOP_CHANNEL_ID;
  else process.env.LOADOUT_SHOP_CHANNEL_ID = originalEnv.channel;
});

describe("seedShopFromStatic and the shop change post", () => {
  test("a first seed (no rows yet) posts nothing", async () => {
    const seeded = await seedShopFromStatic(client);
    expect(seeded.items).toBe(SHOP_ITEMS.length);
    expect(outbox).toEqual([]);
  });

  test("a re-run that changes no catalog field posts nothing", async () => {
    stored = catalogRows();
    await seedShopFromStatic(client);
    expect(outbox).toEqual([]);
  });

  test("a changed price and a retired item are posted once, in the shop channel, with provisional prices", async () => {
    const first = SHOP_ITEMS[0];
    stored = [
      ...catalogRows().map((row) => (row.id === first.id ? { ...row, baseOre: row.baseOre + 5 } : row)),
      { id: "jetson-nano", name: "Jetson Nano", baseOre: 900, blurb: "old", limited: false, active: true },
    ];
    await seedShopFromStatic(client);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ kind: "channel-post:shop", slackId: "C0123456789", href: null });
    expect(outbox[0]?.text).toContain("Shop news. All prices are provisional.");
    expect(outbox[0]?.text).toContain("Out of the shop: Jetson Nano");
    expect(outbox[0]?.text).toContain(`Changed: ${first.name} (price was ${first.baseOre + 5} Ore, now ${first.baseOre} Ore)`);
  });

  test("a price an owner set on Item details is kept and not posted as a change", async () => {
    const first = SHOP_ITEMS[0];
    stored = catalogRows().map((row) => (row.id === first.id ? { ...row, baseOre: row.baseOre + 40, priceSetAt: new Date("2026-12-20T10:00:00Z") } : row));
    await seedShopFromStatic(client);
    expect(stored.find((row) => row.id === first.id)?.baseOre).toBe(first.baseOre + 40);
    expect(outbox).toEqual([]);
  });

  test("with the switch off, nothing is posted even when something changed", async () => {
    process.env.LOADOUT_SHOP_POSTS = "off";
    stored = [{ id: "jetson-nano", name: "Jetson Nano", baseOre: 900, blurb: "old", limited: false, active: true }];
    await seedShopFromStatic(client);
    expect(outbox).toEqual([]);
  });
});

test("concurrent seeds announce a stored price change once", async () => {
  stored = catalogRows();
  stored[0].baseOre += 5;
  await Promise.all([seedShopFromStatic(client), seedShopFromStatic(client)]);
  expect(outbox).toHaveLength(1);
});
