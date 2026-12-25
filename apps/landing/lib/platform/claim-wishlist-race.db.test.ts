// Two small races, against the real database: a fulfiller taken off the roster while they claim, and two saves at the wishlist limit.
// Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `claim-race-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { placeOrder } = await import("./orders-data");
const { addFulfiller, commitOrder, reassignCommitment, removeFulfiller } = await import("./fulfilment-data");
const { claimCustomOrder } = await import("./custom-fulfilment-data");
const { saveItem } = await import("./wishlist-data");
const { WISHLIST_MAX } = await import("./shop-rules");
const { settledOrBlocked, transactionBackendPid } = await import("./lock-waits.test-helper");

const people: string[] = [];
const items: string[] = [];

async function person(name: string, balance = 0): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  if (balance) await db().ledgerEntry.create({ data: { personId: row.id, amountOre: balance, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() } });
  return row.id;
}

async function fulfiller(owner: string): Promise<string> {
  const id = await person("fulfiller");
  expect((await addFulfiller(owner, id, "Joining the fulfilment team.")).ok).toBe(true);
  return id;
}

async function item(name: string): Promise<string> {
  const id = `${RUN}-${name}`;
  items.push(id);
  await db().shopItem.create({ data: { id, name: `Race ${name}`, kind: "Bench and lab", baseOre: 100, tracks: [], active: true, stock: { create: { option: "", stock: 50 } } } });
  return id;
}

async function order(name: string): Promise<string> {
  const buyer = await person("buyer", 1_000);
  const placed = await placeOrder({ personId: buyer, lines: [{ itemId: await item(name), quantity: 1 }] });
  if (!placed.ok) throw new Error(placed.refusal.message);
  return placed.orderId;
}

const openClaims = (fulfillerId: string) => db().fulfillmentCommitment.count({ where: { fulfillerId, doneAt: null } });

// Runs `first` while another transaction holds `lock`, starts `second` once `first` waits on it, then lets both go.
async function interleave<A, B>(lock: Parameters<Parameters<ReturnType<typeof db>["$transaction"]>[0]>[0] extends infer Tx ? (tx: Tx) => Promise<unknown> : never, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  let pending: [Promise<A>, Promise<B>] | undefined;
  await db().$transaction(async (tx) => {
    await lock(tx);
    const pid = await transactionBackendPid(tx);
    const one = first();
    await settledOrBlocked(one, 1, pid);
    const two = second();
    await settledOrBlocked(two, 2, pid);
    pending = [one, two];
  }, { timeout: 15_000 });
  return Promise.all(pending!);
}

describe.skipIf(!HAS_DB)("claim and wishlist races against the database", () => {
  afterAll(async () => {
    await db().shopSave.deleteMany({ where: { personId: { in: people } } });
    await db().customOrder.deleteMany({ where: { personId: { in: people } } });
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: { in: people } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().roleGrant.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
  });

  test("a claim in flight and a removal cannot both go through", async () => {
    const owner = await person("owner");
    const holder = await fulfiller(owner);
    const orderId = await order("in-flight");

    const [claim, removal] = await interleave(
      (tx) => tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`,
      () => commitOrder(orderId, holder, false),
      () => removeFulfiller(owner, holder, "Leaving the fulfilment team."),
    );

    expect(claim.ok).toBe(true);
    expect(removal).toMatchObject({ ok: false });
    expect(await db().roleGrant.count({ where: { personId: holder, role: "fulfiller" } })).toBe(1);
  }, 20_000);

  test("a session read before the removal cannot claim or take over an order", async () => {
    const owner = await person("owner");
    const gone = await fulfiller(owner);
    const orderId = await order("stale-session");
    expect((await removeFulfiller(owner, gone, "Leaving the fulfilment team.")).ok).toBe(true);

    // The last argument is what the session said when the request began.
    expect((await commitOrder(orderId, gone, false, true)).ok).toBe(false);
    expect((await reassignCommitment(orderId, gone, false, true)).ok).toBe(false);
    expect(await openClaims(gone)).toBe(0);
  });

  test("a removed fulfiller cannot claim a Custom Order either", async () => {
    const owner = await person("owner");
    const gone = await fulfiller(owner);
    const buyer = await person("custom-buyer");
    const custom = await db().customOrder.create({ data: { personId: buyer, status: "accepted" }, select: { id: true } });
    expect((await removeFulfiller(owner, gone, "Leaving the fulfilment team.")).ok).toBe(true);

    expect((await claimCustomOrder(custom.id, gone, false)).ok).toBe(false);
    expect((await db().customOrder.findUniqueOrThrow({ where: { id: custom.id }, select: { claimedById: true } })).claimedById).toBeNull();
  });

  test("two saves at once cannot take a wishlist over its limit", async () => {
    const saver = await person("saver");
    const saved = Array.from({ length: WISHLIST_MAX - 1 }, (_, index) => `${RUN}-saved-${index}`);
    items.push(...saved);
    await db().shopItem.createMany({ data: saved.map((id) => ({ id, name: id, kind: "Bench and lab", baseOre: 100, tracks: [] })) });
    await db().shopSave.createMany({ data: saved.map((itemId) => ({ personId: saver, itemId })) });
    const last = [await item("last-a"), await item("last-b")];

    // A lock on the two items holds both inserts, so both saves have counted the list before either row lands.
    const results = await interleave(
      (tx) => tx.$queryRaw`SELECT "id" FROM "ShopItem" WHERE "id" IN (${last[0]}, ${last[1]}) FOR UPDATE`,
      () => saveItem(saver, last[0]),
      () => saveItem(saver, last[1]),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db().shopSave.count({ where: { personId: saver } })).toBe(WISHLIST_MAX);
  }, 30_000);
});
