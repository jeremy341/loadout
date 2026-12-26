// The Reviewer Food Grant against the real database: who can see it, and who can buy it. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { foodGrants, REVIEWER_GRANT } from "./food-grant";
import { DEFAULT_PAY } from "./pay-settings";
import { priceFor } from "./shop";
import { shopItemFromRow } from "./shop-rules";
import { TRACKS } from "./progress";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `food-grant-${Date.now().toString(36)}`;

describe("foodGrants", () => {
  const at = (reviews: number, claimed = 0) => foodGrants(reviews, DEFAULT_PAY.perks, claimed);

  test("one grant at each of 150, 200, 300 and 400 reviews", () => {
    expect([0, 149, 150, 199, 200, 299, 300, 399, 400, 900].map((reviews) => at(reviews).earned)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(at(149)).toMatchObject({ available: 0, next: 150, total: 4 });
    expect(at(400)).toMatchObject({ available: 4, next: null });
  });

  test("grants already bought are taken off, never below none", () => {
    expect(at(200, 1).available).toBe(1);
    expect(at(200, 3).available).toBe(0);
  });

  test("the milestones follow the owners' perk rows that are food grants", () => {
    const perks = [{ reviews: 5, perk: "Food Grant, $20" }, { reviews: 10, perk: "Stickers" }, { reviews: 20, perk: "" }];
    expect(foodGrants(30, perks, 0)).toMatchObject({ earned: 1, total: 1, next: null });
  });

  test("no level discount or sale comes off it, whatever tracks staff tick", () => {
    const item = shopItemFromRow({ id: REVIEWER_GRANT.id, name: "Grant", kind: "Grants", baseOre: 46, tracks: ["Tools"], blurb: "", limited: false }, null);
    const maxed = Object.fromEntries(TRACKS.map((track) => [track, 10_000])) as Parameters<typeof priceFor>[1];
    expect(item.tracks).toEqual([]);
    expect(priceFor(item, maxed, 90)).toMatchObject({ final: 46, percent: 0, sale: 0 });
  });
});

describe.skipIf(!HAS_DB)("buying the food grant", () => {
  const people: string[] = [];
  let created = false;

  const load = async () => ({
    ...(await import("./db")),
    ...(await import("./orders-data")),
    ...(await import("./shop-catalogue")),
    ...(await import("./wishlist-data")),
    ...(await import("./shop-data")),
  });

  async function reviewer(name: string, reviews: number): Promise<string> {
    const { db } = await load();
    const { id } = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
    people.push(id);
    await db().ledgerEntry.create({ data: { personId: id, amountOre: 1_000, status: "confirmed", kind: "dev_seed", reason: "Food grant test", confirmedAt: new Date() } });
    if (reviews) await db().reviewPayout.createMany({ data: Array.from({ length: reviews }, () => ({ reviewerId: id, kind: "approve", amountOre: 2 })) });
    return id;
  }

  const buy = async (personId: string, quantity = 1, useRequisition?: "Tools") =>
    (await load()).placeOrder({ personId, lines: [{ itemId: REVIEWER_GRANT.id, quantity }], useRequisition });

  beforeAll(async () => {
    const { db } = await load();
    // Left alone when the database already has the seeded row.
    if (!(await db().shopItem.findUnique({ where: { id: REVIEWER_GRANT.id } }))) {
      created = true;
      await db().shopItem.create({ data: { id: REVIEWER_GRANT.id, name: REVIEWER_GRANT.name, kind: REVIEWER_GRANT.kind, baseOre: 46, tracks: [], delivery: "digital", stock: { create: { option: "", stock: 1_000 } } } });
    }
  });

  afterAll(async () => {
    const { db } = await load();
    await db().shopOrder.deleteMany({ where: { personId: { in: people } } });
    await db().shopSave.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { actorId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    if (created) await db().shopItem.delete({ where: { id: REVIEWER_GRANT.id } });
  });

  test("someone who never earned one cannot see, save or buy it", async () => {
    const api = await load();
    const id = await reviewer("short", 149);
    const catalogue = await api.buyerCatalogue(id);
    expect(catalogue.find(REVIEWER_GRANT.id)).toBeNull();
    expect(catalogue.items.some((item) => item.id === REVIEWER_GRANT.id)).toBe(false);
    expect((await api.saveItem(id, REVIEWER_GRANT.id)).ok).toBe(false);
    expect(await buy(id)).toMatchObject({ ok: false, refusal: { code: "unknown_item" } });
    expect(await api.shopItemFromDb(REVIEWER_GRANT.id)).toBeNull();
    expect((await api.listShopItems()).some((item) => item.id === REVIEWER_GRANT.id)).toBe(false);
  });

  test("cancelled verdicts do not count", async () => {
    const api = await load();
    const id = await reviewer("cancelled-verdicts", 150);
    const one = await api.db().reviewPayout.findFirstOrThrow({ where: { reviewerId: id } });
    await api.db().reviewPayout.update({ where: { id: one.id }, data: { status: "cancelled" } });
    expect(await buy(id)).toMatchObject({ ok: false, refusal: { code: "unknown_item" } });
  });

  test("two parallel purchases cannot spend one grant, and a cancelled order gives it back", async () => {
    const api = await load();
    const id = await reviewer("parallel", 150);
    expect((await api.buyerCatalogue(id)).find(REVIEWER_GRANT.id)).toMatchObject({ grantsLeft: 1 });
    expect((await api.saveItem(id, REVIEWER_GRANT.id)).ok).toBe(true);

    const results = await Promise.all([buy(id), buy(id)]);
    const placed = results.flatMap((result) => (result.ok ? [result] : []));
    expect(placed).toHaveLength(1);
    expect(placed[0].totalOre).toBe(46);
    expect(results.find((result) => !result.ok)).toMatchObject({ refusal: { code: "locked" } });

    // Used up: off the shelf, but the order keeps its name.
    const after = await api.buyerCatalogue(id);
    expect(after.items.some((item) => item.id === REVIEWER_GRANT.id)).toBe(false);
    expect(after.find(REVIEWER_GRANT.id)).toMatchObject({ name: REVIEWER_GRANT.name, offShelf: true });

    expect((await api.cancelOrder(placed[0].orderId, id)).ok).toBe(true);
    expect((await buy(id)).ok).toBe(true);
  });

  test("no more than the earned number can be bought at once", async () => {
    const id = await reviewer("two", 200);
    expect(await buy(id, 3)).toMatchObject({ ok: false, refusal: { code: "locked" } });
    expect(await buy(id, 1, "Tools")).toMatchObject({ ok: false, refusal: { code: "requisition" } });
    expect(await buy(id, 2)).toMatchObject({ ok: true, totalOre: 92 });
  });
});
