// Shop order placement idempotency against the local test database.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `orders-idempotency-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { placeOrder } = await import("./orders-data");

const people: string[] = [];
const items: string[] = [];

async function fixture(name: string): Promise<{ personId: string; itemId: string }> {
  const person = await db().person.create({
    data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}` },
    select: { id: true },
  });
  people.push(person.id);

  const itemId = `${RUN}-${name}`;
  items.push(itemId);
  await db().shopItem.create({
    data: { id: itemId, name: "Idempotency test item", kind: "Bench and lab", baseOre: 100, tracks: [], active: true },
  });
  await db().shopOptionStock.create({ data: { itemId, option: "", stock: 5 } });
  await db().ledgerEntry.create({
    data: { personId: person.id, amountOre: 1_000, status: "confirmed", kind: "dev_seed", reason: "Order idempotency test balance", confirmedAt: new Date() },
  });
  return { personId: person.id, itemId };
}

const place = (personId: string, itemId: string, requestKey: string) =>
  placeOrder({ personId, requestKey, lines: [{ itemId, quantity: 1 }] });

describe.skipIf(!HAS_DB)("shop order idempotency against the database", () => {
  afterAll(async () => {
    if (!HAS_DB) return;
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
  });

  test("replaying one request key returns the order and debits once", async () => {
    const { personId, itemId } = await fixture("replay");
    const requestKey = `${RUN}-replay-key`;

    const first = await place(personId, itemId, requestKey);
    const replay = await place(personId, itemId, requestKey);

    expect(first.ok).toBe(true);
    expect(replay).toEqual(first);
    expect(await db().shopOrder.count({ where: { personId } })).toBe(1);
    expect(await db().ledgerEntry.count({ where: { personId, kind: "shop_purchase" } })).toBe(1);
    expect((await db().shopOptionStock.findUniqueOrThrow({ where: { itemId_option: { itemId, option: "" } } })).stock).toBe(4);
  });

  test("concurrent submissions with one request key create and debit one order", async () => {
    const { personId, itemId } = await fixture("concurrent");
    const requestKey = `${RUN}-concurrent-key`;

    const results = await Promise.all([
      place(personId, itemId, requestKey),
      place(personId, itemId, requestKey),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    expect(results[0]).toEqual(results[1]);
    expect(await db().shopOrder.count({ where: { personId } })).toBe(1);
    expect(await db().ledgerEntry.count({ where: { personId, kind: "shop_purchase" } })).toBe(1);
  });

  test("a different request key creates a second order", async () => {
    const { personId, itemId } = await fixture("different-key");

    const first = await place(personId, itemId, `${RUN}-different-key-one`);
    const second = await place(personId, itemId, `${RUN}-different-key-two`);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) expect(second.orderId).not.toBe(first.orderId);
    expect(await db().shopOrder.count({ where: { personId } })).toBe(2);
    expect(await db().ledgerEntry.count({ where: { personId, kind: "shop_purchase" } })).toBe(2);
  });
});
