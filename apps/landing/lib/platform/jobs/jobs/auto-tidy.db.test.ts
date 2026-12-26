// The three reversible housekeeping moves. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `auto-tidy-${Date.now().toString(36)}`;
const DAY = 86_400_000;

const { db } = await import("../../db");
const { runAutoTidy } = await import("./auto-tidy");

describe.skipIf(!HAS_DB)("auto-tidy", () => {
  const people: string[] = [];
  const custom: string[] = [];
  const goals: string[] = [];
  const shop: string[] = [];
  afterAll(async () => {
    await db().shopOrder.deleteMany({ where: { id: { in: shop } } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().customOrder.deleteMany({ where: { id: { in: custom } } });
    await db().communityGoal.deleteMany({ where: { id: { in: goals } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });
  const person = async (name: string) => {
    const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name }, select: { id: true } });
    people.push(row.id);
    return row.id;
  };
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const env = { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" };

  test("releases only idle claims with nothing bought and nothing flagged", async () => {
    const [buyer, fulfiller] = [await person("buyer"), await person("fulfiller")];
    await db().fulfiller.create({ data: { personId: fulfiller, addedById: buyer } });
    const order = async (suffix: string, days: number, status = "placed", events: { status: string; at: Date }[] = []) => {
      const row = await db().shopOrder.create({
        data: { number: `${RUN}-${suffix}`, personId: buyer, status, totalOre: 10, commitments: { create: { fulfillerId: fulfiller, committedAt: ago(days) } }, events: { create: events } },
        select: { id: true },
      });
      shop.push(row.id);
      return row.id;
    };
    const flag = { status: "flagged", at: ago(9) };
    const [idle, fresh, bought, flagged] = [await order("idle", 6), await order("fresh", 4), await order("bought", 6, "packed"), await order("flagged", 10, "placed", [flag])];
    // An approved order gets its days again from the approval.
    const approved = await order("approved", 10, "placed", [flag, { status: "flag_cleared", at: ago(1) }]);
    const approvedLongAgo = await order("approved-old", 10, "placed", [flag, { status: "flag_cleared", at: ago(6) }]);

    await runAutoTidy(now, env);
    const open = async (id: string) => db().fulfillmentCommitment.count({ where: { orderId: id, doneAt: null } });
    expect([await open(idle), await open(fresh), await open(bought), await open(flagged)]).toEqual([0, 1, 1, 1]);
    expect([await open(approved), await open(approvedLongAgo)]).toEqual([1, 0]);
  });

  test("lapses an unanswered quote, and leaves it while Custom Orders are off", async () => {
    const buyer = await person("quoted");
    const row = await db().customOrder.create({ data: { personId: buyer, itemName: "Scope", status: "quoted" }, select: { id: true } });
    custom.push(row.id);
    const quote = await db().customOrderQuote.create({
      data: { orderId: row.id, version: 1, exactItem: "Scope", baseOre: 500, discountPercent: 0, priceWithoutRequisitionOre: 500, priceWithRequisitionOre: 500, discountNote: "None.", requisitionNote: "None.", deliveryTerms: "Four weeks.", createdById: buyer, createdAt: ago(15) },
      select: { id: true },
    });
    await db().customOrder.update({ where: { id: row.id }, data: { currentQuoteId: quote.id } });
    const status = async () => (await db().customOrder.findUnique({ where: { id: row.id }, select: { status: true } }))!.status;

    await runAutoTidy(now, {});
    expect(await status()).toBe("quoted");
    await runAutoTidy(now, env);
    expect(await status()).toBe("changes_requested");
  });

  test("closes an ended goal once, so a reopened goal stays open", async () => {
    const goal = async (key: string, endsAt: Date) => {
      const row = await db().communityGoal.create({ data: { key: `${RUN}-${key}`, title: key, body: "x", target: 10, endsAt }, select: { id: true } });
      goals.push(row.id);
      return row.id;
    };
    const [ended, today] = [await goal("ended", ago(3)), await goal("today", ago(0.5))];
    const closed = async (id: string) => (await db().communityGoal.findUnique({ where: { id }, select: { closedAt: true } }))!.closedAt !== null;

    await runAutoTidy(now, env);
    expect([await closed(ended), await closed(today)]).toEqual([true, false]);
    await db().communityGoal.update({ where: { id: ended }, data: { closedAt: null } });
    await runAutoTidy(now, env);
    expect(await closed(ended)).toBe(false);
  });
});
