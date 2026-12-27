// Reviewer desk reads that must stay right past their row caps and count the whole record: the builder page's totals, the
// fulfiller roster, the builders list's ban column and the waiting grant orders. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `reads-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { builderTotals } = await import("./builder-totals");
const { rosterRows } = await import("./fulfilment-desk-data");
const { grantRecords, GRANT_ROWS_MAX } = await import("./grant-records");
const { listPlayers } = await import("@/reviewer-dash/lib/sample/people");
const { personIdsByHandle } = await import("./moderation-data");

const people: string[] = [];
const items: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}`, handle: `${name}-${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

describe.skipIf(!HAS_DB)("reviewer desk reads", () => {
  afterAll(async () => {
    const mine = { in: people };
    await db().ban.deleteMany({ where: { personId: mine } });
    await db().shopOrder.deleteMany({ where: { personId: mine } });
    await db().shopItem.deleteMany({ where: { id: { in: items } } });
    await db().customOrder.deleteMany({ where: { personId: mine } });
    await db().auditEvent.deleteMany({ where: { actorId: mine } });
    await db().ledgerEntry.deleteMany({ where: { personId: mine } });
    await db().project.deleteMany({ where: { ownerId: mine } });
    await db().roleGrant.deleteMany({ where: { personId: mine } });
    await db().person.deleteMany({ where: { id: mine } });
  });

  describe("a builder's totals", () => {
    let owner = "";
    let mate = "";

    beforeAll(async () => {
      owner = await person("owner");
      mate = await person("mate");
      // Approved for 10 hours (4 of them the teammate's), then opened again for an update.
      const project = await db().project.create({ data: { ownerId: owner, title: "Team ship", status: "logging", isUpdate: true, approvedMinutes: 600 } });
      await db().journalEntry.create({ data: { projectId: project.id, authorId: mate, title: "t", body: "b", hours: 4, keptMinutes: 240, status: "approved" } });
      const entry = (personId: string, amountOre: number, kind: string, status = "confirmed") => ({ personId, amountOre, kind, status, reason: "test" });
      await db().ledgerEntry.createMany({ data: [entry(owner, 60, "approved_hours"), entry(mate, 40, "approved_hours"), entry(owner, -25, "shop_purchase"), entry(owner, 5, "approved_hours", "pending")] });
    });

    test("an update does not zero the owner, and spending comes off the Ore", async () => {
      expect(await builderTotals(owner)).toEqual({ ore: 35, pendingOre: 5, approvedMinutes: 360 });
    });

    test("a teammate has their own hours and Ore", async () => {
      expect(await builderTotals(mate)).toEqual({ ore: 40, pendingOre: 0, approvedMinutes: 240 });
    });
  });

  test("the fulfiller roster counts Custom Orders", async () => {
    const fulfiller = await person("fulfiller");
    const buyer = await person("custombuyer");
    await db().roleGrant.create({ data: { personId: fulfiller, role: "fulfiller" } });
    const at = new Date("2026-11-05T10:00:00.000Z");
    await db().customOrder.create({ data: { personId: buyer, status: "accepted", claimedById: fulfiller } });
    await db().customOrder.create({ data: { personId: buyer, status: "accepted", claimedById: fulfiller, orderedAt: at, shippedAt: at } });
    await db().auditEvent.create({ data: { actorId: fulfiller, action: "custom-order.claimed", targetType: "CustomOrder", targetId: "x", reason: "test claim", createdAt: at } });
    const row = (await rosterRows()).find((entry) => entry.personId === fulfiller);
    expect(row).toMatchObject({ inQueue: 1, shipped: 1, lastActive: at });
  });

  test("a ban older than the newest 200 still shows on the builders list", async () => {
    const banned = await person("oldban");
    const other = await person("manybans");
    await db().ban.create({ data: { personId: banned, bannedById: other, reason: "old", createdAt: new Date("2020-01-01T00:00:00.000Z") } });
    await db().ban.createMany({ data: Array.from({ length: 200 }, () => ({ personId: other, bannedById: other, reason: "newer", liftedAt: new Date() })) });
    const rows = await listPlayers(`oldban-${RUN}`);
    expect(rows.find((row) => row.id === banned)?.activeBan).toMatchObject({ user_id: banned, lifted_at: null });
  });

  test("a builder is found by handle, with or without the @", async () => {
    const id = await person("handled");
    await db().person.update({ where: { id }, data: { displayName: "Someone else" } });
    expect(await personIdsByHandle(`@handled-${RUN}`)).toEqual([id]);
  });

  test("a new grant order still shows as waiting after the history cap", async () => {
    const buyer = await person("grantbuyer");
    const itemId = `${RUN}-grant`;
    items.push(itemId);
    await db().shopItem.create({ data: { id: itemId, name: "$5 grant", kind: "grant", baseOre: 1, tracks: [], delivery: "digital" } });
    const rows = Array.from({ length: GRANT_ROWS_MAX + 1 }, (_, index) => ({ id: `${RUN}-o${index}`, number: `${RUN}-${index}`, personId: buyer, totalOre: 1, status: index === GRANT_ROWS_MAX ? "placed" : "delivered", createdAt: new Date(Date.UTC(2021, 0, 1, 0, index)) }));
    await db().shopOrder.createMany({ data: rows });
    await db().shopOrderLine.createMany({ data: rows.map((row) => ({ orderId: row.id, itemId, quantity: 1, unitOre: 1 })) });
    const newest = `${RUN}-o${GRANT_ROWS_MAX}`;
    expect((await grantRecords("waiting")).map((record) => record.id)).toContain(newest);
    const all = await grantRecords("all");
    expect(all.map((record) => record.id)).toContain(newest);
    expect(all.map((record) => record.createdAt.getTime())).toEqual(all.map((record) => record.createdAt.getTime()).sort((a, b) => a - b));
  });
});
