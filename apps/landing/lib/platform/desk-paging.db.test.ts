// Desk lists past their old row limits, against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `page-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { listDeskRows } = await import("./fulfilment-desk-data");
const { parseDeskFilters } = await import("./fulfilment-desk");
const moderation = await import("./moderation-data");
const { pageStaffIdeas } = await import("./ideas-data");

const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000);
const ORDERS = 2010;

describe.skipIf(!HAS_DB)("long desk lists against the database", () => {
  let buyer = "";
  let fulfiller = "";
  const owner = () => ({ personId: "nobody-here", isOwner: true });
  // Every filter below also searches for this run, so rows left by other tests are not counted.
  const desk = (params: Record<string, string>, viewer = owner()) => listDeskRows(parseDeskFilters(params, true), viewer);
  const orderId = (n: number) => `${RUN}-o${n}`;

  beforeAll(async () => {
    buyer = (await db().person.create({ data: { email: `${RUN}-buyer@example.test`, displayName: `Secretname ${RUN}`, handle: `${RUN}-buyer` } })).id;
    fulfiller = (await db().person.create({ data: { email: `${RUN}-ful@example.test`, displayName: `Ful ${RUN}` } })).id;
    await db().fulfiller.create({ data: { personId: fulfiller, addedById: fulfiller } });
    await db().shopItem.create({ data: { id: `${RUN}-item`, name: `Widget ${RUN}`, kind: "tool", baseOre: 10, tracks: [] } });
    const numbers = Array.from({ length: ORDERS }, (_, n) => n);
    await db().shopOrder.createMany({ data: numbers.map((n) => ({ id: orderId(n), number: `${RUN}-${n}`, personId: buyer, totalOre: 10, createdAt: day(n) })) });
    await db().shopOrderLine.createMany({ data: numbers.map((n) => ({ orderId: orderId(n), itemId: `${RUN}-item`, quantity: 1, unitOre: 10 })) });
    // Order 1 is claimed and flagged, order 2 packed and flagged then cleared, order 3 delivered.
    await db().fulfillmentCommitment.create({ data: { orderId: orderId(1), fulfillerId: fulfiller, committedAt: day(3000) } });
    await db().shopOrder.update({ where: { id: orderId(2) }, data: { status: "packed" } });
    await db().shopOrder.update({ where: { id: orderId(3) }, data: { status: "delivered" } });
    await db().orderStatusEvent.createMany({
      data: [
        { orderId: orderId(1), status: "flagged", at: day(10) },
        { orderId: orderId(2), status: "flagged", at: day(10) },
        { orderId: orderId(2), status: "flag_cleared", at: day(11) },
      ],
    });
    await db().customOrder.create({ data: { id: `${RUN}-custom`, personId: buyer, itemName: `Gadget ${RUN}`, createdAt: day(5000) } });
    await db().idea.createMany({ data: Array.from({ length: 520 }, (_, n) => ({ authorId: buyer, title: `Idea ${n} ${RUN}`, body: "b", createdAt: day(n) })) });
  });

  afterAll(async () => {
    await db().fulfillmentCommitment.deleteMany({ where: { fulfillerId: fulfiller } });
    await db().shopOrder.deleteMany({ where: { personId: buyer } });
    await db().shopItem.deleteMany({ where: { id: `${RUN}-item` } });
    await db().fulfiller.deleteMany({ where: { personId: fulfiller } });
    await db().customOrder.deleteMany({ where: { personId: buyer } });
    await db().ban.deleteMany({ where: { personId: buyer } });
    await db().banProposal.deleteMany({ where: { personId: buyer } });
    await db().report.deleteMany({ where: { reporterId: fulfiller } });
    await db().project.deleteMany({ where: { ownerId: buyer } });
    await db().person.deleteMany({ where: { id: { in: [buyer, fulfiller] } } });
  });

  test("the fulfilment desk counts and reaches every order, past 2000 of a kind", async () => {
    const first = await desk({ q: RUN, sort: "newest" });
    // 2009 open shop orders (one is delivered) and the undecided Custom Order, newest first.
    expect(first).toMatchObject({ total: 2010, pages: 81, page: 1 });
    expect(first.rows[0]).toMatchObject({ kind: "custom", item: `Gadget ${RUN}`, stage: null });
    const last = await desk({ q: RUN, sort: "newest", page: "81" });
    expect(last.rows.map((row) => row.label)).toEqual([10, 9, 8, 7, 6, 5, 4, 2, 1, 0].map((n) => `${RUN}-${n}`));
    expect((await desk({ q: RUN, sort: "oldest" })).rows[0]?.label).toBe(`${RUN}-0`);
    expect((await desk({ q: RUN, page: "500" })).page).toBe(81);
  });

  test("stage, claim, flag, type and sort filters are applied before the page is cut", async () => {
    const labels = async (params: Record<string, string>, viewer = owner()) => (await desk({ q: RUN, ...params }, viewer)).rows.map((row) => row.label);
    expect(await labels({ stage: "sourcing" })).toEqual([`${RUN}-1`]);
    expect(await labels({ stage: "ordered" })).toEqual([`${RUN}-2`]);
    expect(await labels({ stage: "delivered" })).toEqual([`${RUN}-3`]);
    expect(await labels({ flagged: "1" })).toEqual([`${RUN}-1`]);
    expect(await labels({ mine: "1" }, { personId: fulfiller, isOwner: false })).toEqual([`${RUN}-1`]);
    expect(await labels({ fulfiller })).toEqual([`${RUN}-1`]);
    expect((await desk({ q: RUN, type: "custom" })).total).toBe(1);
    expect((await desk({ q: RUN, type: "shop", stage: "all" })).total).toBe(ORDERS);
    // The claim on order 1 is the newest thing to happen to any of them, so it has waited the least; delivered sorts last.
    const idle = await desk({ q: RUN, type: "shop", stage: "all", sort: "idle", page: "81" });
    expect(idle.rows.slice(-2).map((row) => row.label)).toEqual([`${RUN}-1`, `${RUN}-3`]);
  });

  test("the buyer's name is searched only for someone who may see it", async () => {
    const other = { personId: fulfiller, isOwner: false };
    expect((await desk({ q: `Secretname ${RUN}` })).total).toBe(ORDERS - 1);
    expect((await desk({ q: `Secretname ${RUN}` }, other)).rows.map((row) => row.label)).toEqual([`${RUN}-1`]);
    expect((await desk({ q: `widget ${RUN}` }, other)).total).toBe(ORDERS - 1);
    expect((await desk({ q: "%" })).total).toBe(0);
    // CO-XXXXXX, as the buyer's notices name a Custom Order.
    expect((await desk({ q: "co-custom", type: "custom" })).rows.map((row) => row.item)).toContain(`Gadget ${RUN}`);
  });

  test("ideas past 500 are counted and reachable", async () => {
    const found = await pageStaffIdeas(RUN, "11");
    expect(found).toMatchObject({ total: 520, pages: 11 });
    expect(found.rows.at(-1)?.title).toBe(`Idea 0 ${RUN}`);
  });

  test("ban proposals page past 200 with the flagged projects merged in by date", async () => {
    const before = (await moderation.pageOpenProposalRows(undefined)).total;
    await db().banProposal.createMany({
      data: Array.from({ length: 205 }, (_, n) => ({ personId: buyer, proposedById: fulfiller, reason: `p${n}`, createdAt: day(20000 + n) })),
    });
    await db().project.create({
      data: { ownerId: buyer, title: `Flagged ${RUN}`, description: "d", track: "Tools", proposedBanBy: fulfiller, proposedBanReason: "flagged", statusChangedAt: day(20000 + 154.5) },
    });
    const first = await moderation.pageOpenProposalRows("1");
    expect(first.total).toBe(before + 206);
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0]?.reason).toBe("p204");
    expect(first.rows.map((row) => row.reason)).toContain("p155");
    expect((await moderation.pageOpenProposalRows("2")).rows[0]?.reason).toBe("flagged");
    expect((await moderation.listOpenProposalRowsFor(buyer)).length).toBe(206);
  });

  test("reports on a builder count past 50, and the open ones past the page", async () => {
    const project = await db().project.findFirstOrThrow({ where: { ownerId: buyer } });
    await db().report.createMany({
      data: Array.from({ length: 60 }, (_, n) => ({ reporterId: fulfiller, targetType: "project", targetId: project.id, reason: "r", status: n < 4 ? "open" : "dismissed", createdAt: day(n) })),
    });
    const found = await moderation.pageReportRowsAgainstOwner(buyer, "2");
    expect(found).toMatchObject({ total: 60, open: 4, pages: 2 });
    expect(found.rows).toHaveLength(10);
  });

  test("bans in force are counted apart from how many are returned", async () => {
    const before = (await moderation.activeBanRows(1)).total;
    await db().ban.createMany({
      data: [
        ...Array.from({ length: 3 }, () => ({ personId: buyer, bannedById: fulfiller, reason: "x" })),
        { personId: buyer, bannedById: fulfiller, reason: "over", expiresAt: day(0) },
        { personId: buyer, bannedById: fulfiller, reason: "lifted", liftedAt: day(0) },
      ],
    });
    const found = await moderation.activeBanRows(2);
    expect(found.total).toBe(before + 3);
    expect(found.rows).toHaveLength(2);
  });
});
