// A banned buyer's order cannot be bought or sent until an owner allows that order. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `banbuy${Date.now().toString(36)}`;

const { db } = await import("./db");
const orders = await import("./orders-data");
const banned = await import("./banned-buyer");

describe.skipIf(!HAS_DB)("orders of a banned account", () => {
  let buyer = "";
  let sender = "";
  let orderId = "";

  beforeAll(async () => {
    buyer = (await db().person.create({ data: { email: `${RUN}-b@example.test`, displayName: "Buyer" }, select: { id: true } })).id;
    sender = (await db().person.create({ data: { email: `${RUN}-s@example.test`, displayName: "Sender" }, select: { id: true } })).id;
    orderId = (await db().shopOrder.create({ data: { number: `LO-${RUN}`.toUpperCase(), personId: buyer, status: "packed", totalOre: 10 }, select: { id: true } })).id;
    await db().fulfiller.create({ data: { personId: sender, addedById: sender } });
    await db().fulfillmentCommitment.create({ data: { orderId, fulfillerId: sender } });
    await db().person.update({ where: { id: buyer }, data: { bannedAt: new Date() } });
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: orderId } });
    await db().fulfillmentCommitment.deleteMany({ where: { orderId } });
    await db().orderStatusEvent.deleteMany({ where: { orderId } });
    await db().shopOrder.deleteMany({ where: { id: orderId } });
    await db().ledgerEntry.deleteMany({ where: { personId: sender } });
    await db().notification.deleteMany({ where: { personId: { in: [buyer, sender] } } });
    await db().fulfiller.deleteMany({ where: { personId: sender } });
    await db().person.deleteMany({ where: { id: { in: [buyer, sender] } } });
  });

  const ship = () => orders.shipOrder(orderId, sender, { trackingNumber: "TRACK123" }, false);

  test("is not shipped until an owner allows it, and a later ban asks again", async () => {
    expect(await ship()).toEqual({ ok: false, code: "banned_buyer", message: banned.BANNED_BUYER_MESSAGE });
    expect((await banned.allowBannedSend("shop", orderId, buyer, "My own order, please")).ok).toBe(false);
    expect((await banned.allowBannedSend("shop", orderId, "owner-1", "short")).ok).toBe(false);
    expect(await banned.allowBannedSend("shop", orderId, "owner-1", "Ordered before the ban, send it")).toEqual({ ok: true });
    expect(await banned.bannedSendBlocked(db(), "shop", orderId, buyer)).toBe(false);
    await db().person.update({ where: { id: buyer }, data: { bannedAt: new Date(Date.now() + 60_000) } });
    expect(await banned.bannedSendBlocked(db(), "shop", orderId, buyer)).toBe(true);
  });

  test("a temporary ban that has run out blocks nothing", async () => {
    await db().ban.create({ data: { personId: buyer, bannedById: sender, reason: "a while ago", expiresAt: new Date(Date.now() - 1000) } });
    expect(await banned.bannedSince(db(), buyer)).toBeNull();
    await db().ban.deleteMany({ where: { personId: buyer } });
  });
});
