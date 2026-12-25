// Many orders at once against the local test database: every one waits its turn and goes through. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";
import { Client } from "pg";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `orders-burst-${Date.now().toString(36)}`;
const BURST = 12;

const { db } = await import("./db");
const { placeOrder } = await import("./orders-data");

const people: string[] = [];
const itemId = `${RUN}-item`;

async function buyer(index: number): Promise<string> {
  const person = await db().person.create({ data: { email: `${RUN}-${index}@example.test`, displayName: `Burst ${index} ${RUN}` }, select: { id: true } });
  people.push(person.id);
  await db().ledgerEntry.create({ data: { personId: person.id, amountOre: 1_000, status: "confirmed", kind: "dev_seed", reason: "Burst test balance", confirmedAt: new Date() } });
  return person.id;
}

describe.skipIf(!HAS_DB)("a burst of orders against the database", () => {
  afterAll(async () => {
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { actorId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: itemId } });
  });

  test(`${BURST} orders that queue for longer than Prisma's default wait all go through`, async () => {
    await db().shopItem.create({ data: { id: itemId, name: "Burst test item", kind: "Bench and lab", baseOre: 100, tracks: [], active: true } });
    await db().shopOptionStock.create({ data: { itemId, option: "", stock: BURST } });
    const buyers = await Promise.all(Array.from({ length: BURST }, (_, index) => buyer(index)));

    // Its own connection, so it takes none of the pool: it holds the order-number lock while every order queues behind it.
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    let results: Awaited<ReturnType<typeof placeOrder>>[];
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT pg_advisory_xact_lock(hashtext('loadout:shop-order-number'))");
      const placing = Promise.allSettled(buyers.map((personId) => placeOrder({ personId, lines: [{ itemId, quantity: 1 }] })));
      // Asked on the holder's connection: the orders may be holding every connection in the pool.
      const waiting = async () => (await holder.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'")).rows[0].n as number;
      while ((await waiting()) < 1) await Bun.sleep(20);
      // Prisma gives up on starting a transaction after two seconds unless it is told to wait longer.
      await Bun.sleep(3_000);
      await holder.query("COMMIT");
      const settled = await placing;
      expect(settled.flatMap((entry) => (entry.status === "rejected" ? [String(entry.reason)] : []))).toEqual([]);
      results = settled.flatMap((entry) => (entry.status === "fulfilled" ? [entry.value] : []));
    } finally {
      await holder.end();
    }

    expect(results.filter((result) => result.ok)).toHaveLength(BURST);
    expect(new Set(results.map((result) => (result.ok ? result.number : ""))).size).toBe(BURST);
    expect((await db().shopOptionStock.findUniqueOrThrow({ where: { itemId_option: { itemId, option: "" } } })).stock).toBe(0);
  }, 30_000);
});
