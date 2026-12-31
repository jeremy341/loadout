// Staff pay in tenths of an Ore against a real database: each payment has its own ledger row, only whole Ore can be spent and
// the rest carries over.
// Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `staff-pay-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { creditStaffPay } = await import("./staff-pay");
const { payableByReviewer, payReviewer } = await import("./pay-settings-data");
const { ledgerBalances, listLedger } = await import("./ledger-data");
const { ledgerEarnedSpent } = await import("./ledger-totals-data");
const { ownLedger } = await import("./api-v1/queries-data");
const { oreLog, parseOreLog } = await import("./ore-log");
const { builderTotals } = await import("./builder-totals");
const { canSpend } = await import("./ledger");

describe.skipIf(!HAS_DB)("staff pay against the database", () => {
  const people: string[] = [];
  const person = async (name: string) => {
    const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${RUN} ${name}` } });
    people.push(row.id);
    return row.id;
  };
  const pay = (personId: string, tenths: number, source: "review" | "fulfilment" = "review") =>
    db().$transaction((tx) => creditStaffPay(tx, { personId, tenths, source, reason: `${RUN} pay` }, new Date()));
  const ledger = (personId: string) => db().ledgerEntry.findMany({ where: { personId }, orderBy: { createdAt: "asc" }, select: { amountOre: true, partTenths: true, kind: true } });
  // What can be spent: the whole Ore only.
  const balance = async (personId: string) => (await ledger(personId)).reduce((sum, entry) => sum + entry.amountOre, 0);

  // The part of an Ore paid but not yet spendable.
  const staffCarryTenths = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId }, _sum: { partTenths: true } }))._sum.partTenths ?? 0;

  afterAll(async () => {
    await db().staffPay.deleteMany({ where: { personId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("360.2 buys something for 360 and keeps the 0.2, and does not buy something for 361", async () => {
    const staff = await person("spend");
    await pay(staff, 3602);
    const before = (await ledgerBalances(staff)).available;
    expect((await ledgerBalances(staff)).shown).toBe(360.2);
    expect([canSpend(before, 360), canSpend(before, 361)]).toEqual([true, false]);
    await db().ledgerEntry.create({ data: { personId: staff, amountOre: -360, status: "confirmed", kind: "shop_purchase", reason: `${RUN} buy`, confirmedAt: new Date() } });
    expect((await ledgerBalances(staff)).shown).toBe(0.2);
  });

  test("the rows, the balance, the totals and the API read the same figure", async () => {
    const staff = await person("same");
    for (const tenths of [5, 5, 5, 15]) await pay(staff, tenths);
    await db().ledgerEntry.create({ data: { personId: staff, amountOre: -2, status: "confirmed", kind: "shop_purchase", reason: `${RUN} buy`, confirmedAt: new Date() } });
    await pay(staff, 5);

    expect(await ledgerBalances(staff)).toMatchObject({ available: 1, shown: 1.5 });
    const rows = (await listLedger(staff)).map((row) => row.amountOre);
    expect([...rows].sort((a, b) => a - b)).toEqual([-2, 0.5, 0.5, 0.5, 0.5, 1.5]);
    const totals = await ledgerEarnedSpent(staff);
    expect(totals).toEqual({ earned: 3.5, spent: 2 });
    expect((await ownLedger(staff, null, 20)).map((row) => row.amountOre)).toEqual(rows);
    expect((await oreLog(parseOreLog({ person: staff }))).rows.map((row) => row.amountOre)).toEqual(rows);
    expect((await builderTotals(staff)).ore).toBe(1.5);
  });

  test("two halves make one Ore on the balance", async () => {
    const reviewer = await person("halves");
    await pay(reviewer, 5);
    expect(await ledger(reviewer)).toEqual([{ amountOre: 0, partTenths: 5, kind: "adjustment" }]);
    expect((await ledgerBalances(reviewer)).available).toBe(0);
    expect((await ledgerBalances(reviewer)).shown).toBe(0.5);
    await pay(reviewer, 5);
    expect(await ledger(reviewer)).toEqual([{ amountOre: 0, partTenths: 5, kind: "adjustment" }, { amountOre: 1, partTenths: -5, kind: "adjustment" }]);
    expect(await staffCarryTenths(reviewer)).toBe(0);
  });

  test("the part Ore carries across reviewing and fulfilling", async () => {
    const staff = await person("both");
    await pay(staff, 15, "fulfilment");
    expect(await ledger(staff)).toEqual([{ amountOre: 1, partTenths: 5, kind: "fulfilment_payout" }]);
    await pay(staff, 12);
    await pay(staff, 5, "fulfilment");
    expect(await balance(staff)).toBe(3);
    expect(await staffCarryTenths(staff)).toBe(2);
  });

  test("payments made at the same moment do not count the same part twice", async () => {
    const busy = await person("busy");
    await Promise.all(Array.from({ length: 6 }, () => pay(busy, 5)));
    expect(await balance(busy)).toBe(3);
    expect(await staffCarryTenths(busy)).toBe(0);
  });

  test("half an Ore of review pay is due, can be paid out, and is not lost", async () => {
    const reviewer = await person("half-due");
    const owner = await person("half-owner");
    const half = () => db().reviewPayout.create({ data: { reviewerId: reviewer, kind: "needs-changes", amountOre: 0, amountTenths: 5 } });
    const due = async () => (await payableByReviewer()).find((entry) => entry.reviewerId === reviewer)?.ore;
    await half();
    expect(await due()).toBe(0.5);
    expect(await payReviewer(reviewer, owner)).toEqual({ ok: true, ore: 0.5 });
    expect(await balance(reviewer)).toBe(0);
    await half();
    expect(await payReviewer(reviewer, owner)).toEqual({ ok: true, ore: 0.5 });
    expect(await balance(reviewer)).toBe(1);
  });

  test("paying out while another payment to the same person is landing counts the part Ore once", async () => {
    const staff = await person("overlap");
    const owner = await person("overlap-owner");
    await pay(staff, 5);
    await db().reviewPayout.create({ data: { reviewerId: staff, kind: "needs-changes", amountOre: 0, amountTenths: 5 } });
    let payOut: ReturnType<typeof payReviewer> | undefined;
    // The other payment holds the person while the pay-out reads what is due, and lands before the pay-out can add up.
    await db().$transaction(async (tx) => {
      await creditStaffPay(tx, { personId: staff, tenths: 5, source: "fulfilment", reason: `${RUN} pay` }, new Date());
      payOut = payReviewer(staff, owner);
      await Bun.sleep(500);
    });
    expect(await payOut).toEqual({ ok: true, ore: 0.5 });
    expect(await balance(staff)).toBe(1);
    expect(await staffCarryTenths(staff)).toBe(5);
  });

  test("a review payout written with whole Ore only, as the previous release writes it, gets its tenths", async () => {
    const reviewer = await person("older");
    const row = await db().reviewPayout.create({ data: { reviewerId: reviewer, kind: "approve", amountOre: 2 } });
    expect((await db().reviewPayout.findUniqueOrThrow({ where: { id: row.id } })).amountTenths).toBe(20);
  });
});
