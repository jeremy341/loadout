import { describe, expect, test } from "bun:test";
import { DISCOUNT_CAP_PERCENT } from "../platform/shop";
import { bestDiscountPercent, requisitionsAvailable, requisitionsEarned } from "../platform/requisitions";
import {
  builderBalances,
  costAtDiscount,
  discountRatio,
  formatOre,
  formatUsd,
  fundingEstimate,
  openOrdersToBuy,
  oreByTrack,
  oreCents,
  ordersByMonth,
  ordersByWeek,
  PLATFORM_BUDGET_CENTS,
  platformCentsPerDay,
  reserves,
  RUN_DAYS,
  sampleBudgetData,
  type BudgetData,
  type BudgetOrder,
  UNIFIED_FUNDING_CENTS_PER_HOUR,
} from "./budget";
import { baseOreTotal, FULFILMENT_ORDERS, oreTotal } from "./fulfilment";
import { PLAYERS } from "./people";

describe("the decided figures", () => {
  test("the platform costs $300 for an 80 day run, which is $3.75 a day", () => {
    expect(PLATFORM_BUDGET_CENTS).toBe(30_000);
    expect(RUN_DAYS).toBe(80);
    expect(platformCentsPerDay()).toBe(375);
    expect(formatUsd(PLATFORM_BUDGET_CENTS)).toBe("$300.00");
  });

  test("10 Ore is $4.35", () => {
    expect(oreCents(10)).toBe(435);
    expect(oreCents(0)).toBe(0);
    expect(oreCents(-5)).toBe(0);
    expect(oreCents(4)).toBe(174);
    expect(oreCents(1)).toBe(44);
    expect(formatUsd(oreCents(1000))).toBe("$435.00");
  });

  test("expected funding is $8.50 an approved hour, less what may still be paid and past order items", () => {
    expect(UNIFIED_FUNDING_CENTS_PER_HOUR).toBe(850);
    const orders: BudgetOrder[] = [
      { open: false, placedAt: new Date(0), paidOre: 8, baseOre: 10 },
      { open: true, placedAt: new Date(0), paidOre: 20, baseOre: 20 },
    ];
    const data: BudgetData = { ...sampleBudgetData(), approvedHours: 10, orders, builders: [], reviewerPay: { pendingOre: 0, paidOre: 0 } };
    expect(fundingEstimate(data)).toEqual({ hours: 10, fundingCents: 8500, owedCents: 870, pastOrderCents: 435, leftCents: 7195 });
    expect(fundingEstimate({ ...data, approvedHours: 0 }).leftCents).toBe(-1305);
  });

  test("money and Ore read plainly", () => {
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(123456)).toBe("$1,234.56");
    expect(formatUsd(-250)).toBe("−$2.50");
    expect(formatOre(1234)).toBe("1,234 Ore");
  });

});

describe("what is still owed", () => {
  const sample = sampleBudgetData();

  test("a balance is what was earned less what was spent, and never below zero", () => {
    const rows = builderBalances();
    for (const row of rows) {
      expect(row.balance).toBe(Math.max(0, row.earned - row.spent));
      expect(row.balance).toBeGreaterThanOrEqual(0);
    }
    const sorted = [...rows].sort((a, b) => b.balance - a.balance || a.handle.localeCompare(b.handle));
    expect(rows).toEqual(sorted);
  });

  test("a builder with orders has them taken off", () => {
    const buyer = FULFILMENT_ORDERS[3].buyer;
    const row = builderBalances().find((item) => item.handle === buyer);
    expect(row?.spent).toBe(FULFILMENT_ORDERS.filter((order) => order.buyer === buyer && (order.status as string) !== "cancelled").reduce((sum, order) => sum + oreTotal(order), 0));
  });

  test("only orders whose items are not bought yet are reserved", () => {
    const open = openOrdersToBuy();
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((order) => ["new", "claimed"].includes(order.status))).toBe(true);
    expect(sample.orders.filter((order) => order.open)).toHaveLength(open.length);
  });

  test("a cancelled order costs nothing", () => {
    const cancelled = FULFILMENT_ORDERS.find((order) => (order.status as string) === "cancelled");
    if (!cancelled) return;
    expect(openOrdersToBuy([cancelled])).toEqual([]);
    expect(sampleBudgetData(PLAYERS, [cancelled]).orders).toEqual([]);
    expect(builderBalances(PLAYERS, [cancelled]).find((row) => row.handle === cancelled.buyer)?.spent ?? 0).toBe(0);
  });

  test("the total is the two lines, counted once", () => {
    const owed = reserves(sample);
    expect(owed.lines.map((line) => line.id)).toEqual(["balances", "open-orders", "reviewer-pay"]);
    for (const key of ["ore", "cents", "expectedCents", "maxCents"] as const) {
      const total = { ore: owed.totalOre, cents: owed.totalCents, expectedCents: owed.totalExpectedCents, maxCents: owed.totalMaxCents }[key];
      expect(total).toBe(owed.lines[0][key] + owed.lines[1][key] + owed.lines[2][key]);
    }
    expect(reserves({ ...sample, builders: [], orders: [] }).totalMaxCents).toBe(0);
  });

  test("reviewer pay owed is reserved at the internal rate, and paid-out pay is not", () => {
    const owed = reserves({ ...sample, builders: [], orders: [], reviewerPay: { pendingOre: 30, paidOre: 500 } });
    const pay = owed.lines.find((line) => line.id === "reviewer-pay");
    expect(pay).toMatchObject({ ore: 30, cents: oreCents(30), expectedCents: oreCents(30), maxCents: oreCents(30) });
    expect(pay?.note).toContain("500 Ore has been paid out");
    expect(owed.totalOre).toBe(30);
  });

  test("open orders cost their items before the builders' discounts", () => {
    const [, open] = reserves(sample).lines;
    expect(open.cents).toBe(oreCents(openOrdersToBuy().reduce((sum, order) => sum + Math.max(baseOreTotal(order), oreTotal(order)), 0)));
    expect(open.cents).toBeGreaterThanOrEqual(oreCents(open.ore));
    expect(open.expectedCents).toBe(open.cents);
    expect(open.maxCents).toBe(open.cents);
  });

  test("a balance costs at most its value at that builder's own best discount, not 40% for everyone", () => {
    const data: BudgetData = { ...sample, orders: [], builders: [{ balanceOre: 100, bestDiscountPercent: 0 }, { balanceOre: 100, bestDiscountPercent: 20 }, { balanceOre: 0, bestDiscountPercent: 40 }] };
    const [balances] = reserves(data).lines;
    expect(balances.cents).toBe(8700);
    expect(balances.maxCents).toBe(4350 + costAtDiscount(4350, 20));
    expect(balances.maxCents).toBeLessThan(costAtDiscount(8700, DISCOUNT_CAP_PERCENT));
    expect(costAtDiscount(600, 40)).toBe(1000);
    expect(costAtDiscount(600, 90)).toBe(1000);
    expect(costAtDiscount(600, 0)).toBe(600);
  });

  test("the expected cost uses the discount builders got on past orders, between the plain rate and the most", () => {
    const orders: BudgetOrder[] = [{ open: false, placedAt: new Date(0), paidOre: 80, baseOre: 100 }];
    expect(discountRatio(orders)).toBe(1.25);
    expect(discountRatio([])).toBe(1);
    const owed = reserves({ ...sample, orders, builders: [{ balanceOre: 100, bestDiscountPercent: 40 }] });
    expect(owed.lines[0].expectedCents).toBe(Math.round(4350 * 1.25));
    const capped = reserves({ ...sample, orders, builders: [{ balanceOre: 100, bestDiscountPercent: 10 }] });
    expect(capped.lines[0].expectedCents).toBe(capped.lines[0].maxCents);
  });

  test("each sample builder's best discount is their best track's level discount plus a requisition, never above the cap", () => {
    for (const [index, player] of PLAYERS.entries()) {
      const best = sample.builders[index].bestDiscountPercent;
      expect(best).toBe(bestDiscountPercent(player.approved, requisitionsAvailable(requisitionsEarned(player.approved))));
      expect(best).toBeLessThanOrEqual(DISCOUNT_CAP_PERCENT);
    }
  });

  test("a running shop-wide sale is named on the balances line, and none is named without one", () => {
    const data: BudgetData = { ...sample, builders: [{ balanceOre: 1000, bestDiscountPercent: 25 }], salePercent: 15 };
    expect(reserves(data).lines.find((line) => line.id === "balances")?.note).toContain("with the 15% shop-wide sale on top");
    expect(reserves(sample).lines.find((line) => line.id === "balances")?.note).not.toContain("sale");
    expect(reserves(data).lines.find((line) => line.id === "balances")?.maxCents).toBe(costAtDiscount(oreCents(1000), 25));
  });
});

describe("the tables", () => {
  const sample = sampleBudgetData();

  test("orders by month are newest first and add up to every order", () => {
    const rows = ordersByMonth(sample.orders);
    const counted = FULFILMENT_ORDERS.filter((order) => (order.status as string) !== "cancelled");
    expect(rows.reduce((sum, row) => sum + row.orders, 0)).toBe(counted.length);
    expect(rows.reduce((sum, row) => sum + row.ore, 0)).toBe(counted.reduce((sum, order) => sum + oreTotal(order), 0));
    expect(rows[0].month).toBe("Nov 2026");
    expect(Math.max(...rows.map((row) => row.share))).toBe(100);
    expect(ordersByMonth([])).toEqual([]);
  });

  test("orders by week run oldest first, at least four weeks, and add up to every order", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    const at = (daysAgo: number): BudgetOrder => ({ open: false, placedAt: new Date(now.getTime() - daysAgo * 86_400_000), paidOre: 10, baseOre: 20 });
    expect(ordersByWeek([], now)).toEqual([]);
    expect(ordersByWeek([at(0)], now).map((row) => row.orders)).toEqual([0, 0, 0, 1]);
    const rows = ordersByWeek([at(1), at(8), at(40)], now);
    expect(rows.map((row) => row.orders)).toEqual([1, 0, 0, 0, 1, 1]);
    expect(rows.at(-1)).toMatchObject({ ore: 10, cents: oreCents(20), to: now });
  });

  test("Ore by track covers the four tracks at ten Ore an hour", () => {
    const rows = oreByTrack(sample.tracks);
    expect(rows.map((row) => row.track)).toEqual(["Tools", "Systems", "Compute", "Hardware"]);
    for (const row of rows) expect(row.ore).toBe(Math.round(row.hours * 10));
    expect(Math.max(...rows.map((row) => row.share))).toBe(100);
    expect(oreByTrack([]).every((row) => row.share === 0 && row.ore === 0)).toBe(true);
  });
});
