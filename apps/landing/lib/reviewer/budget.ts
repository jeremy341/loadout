import { TRACKS, type Track } from "../platform/progress";
import { DISCOUNT_CAP_PERCENT, ORE_PER_HOUR } from "../platform/shop";
import { USD_PER_TEN_ORE } from "../platform/review";
import { baseOreTotal, FULFILMENT_ORDERS, oreTotal, type FulfilmentOrder } from "./fulfilment";
import { bestDiscountPercent, requisitionsAvailable, requisitionsEarned } from "../platform/requisitions";
import { SAMPLE_NOW } from "./moderation";
import { PLAYERS, approvedTotal, type Player } from "./people";

// The Budget page, after Pixl's migration-free budget report (references/pixl/apps/internal-dashboard/app/budget and lib/budget*.ts):
// cash, rewards still owed, and what remains, all read from tables that already exist, with no accounting writes. Cash
// comes from HCB (lib/platform/hcb-cash.ts) once it is connected, and until then the page says so. It also shows the platform budget
// the owner decided, the Ore builders hold and the open orders that have to be bought: read live from the database on every load
// (lib/platform/budget-data.ts), or from the sample in a preview with no database.
// Pixl's pixel wallets and Trial rewards do not exist here, so those lines are left out. Reviewers are paid in Ore for each verdict
// (review-rules.ts reviewPayoutFor), and the pay not paid out yet is one of the reserves.
//
// Decided (owner, 25 Oct 2026): the platform costs $300 for the run, and the run is 80 days. 10 Ore = $4.35 (owner, 14 Nov 2026),
// an internal budgeting rate that is never promised to builders as a cash value (plans/ROADMAP.md). Funding is expected at $8.50 for
// each approved hour shipped to the Unified DB (owner, 26 Dec 2026).

export const PLATFORM_BUDGET_CENTS = 30_000;
export const RUN_DAYS = 80;
// Funding for each approved hour once it is shipped to the Unified DB (owner, 26 Dec 2026). Expected money, not cash received; staff only.
export const UNIFIED_FUNDING_CENTS_PER_HOUR = 850;
export const ORE_PER_TEN_CENTS = Math.round(USD_PER_TEN_ORE * 100); // 10 Ore in cents, from the one rate in lib/platform/review.ts

// Whole cents for an amount of Ore at the internal rate.
export function oreCents(ore: number): number {
  return Math.round((Math.max(0, ore) * ORE_PER_TEN_CENTS) / 10);
}

// "$300.00". Dollars with two decimals and a real minus for a negative amount.
export function formatUsd(cents: number): string {
  const whole = Math.abs(Math.round(cents));
  const text = `$${Math.floor(whole / 100).toLocaleString("en-US")}.${String(whole % 100).padStart(2, "0")}`;
  return cents < 0 ? `−${text}` : text;
}

export function formatOre(ore: number): string {
  // Staff pay comes in tenths and keeps them; an estimate with more places is shown whole.
  const tenths = Math.round(ore * 10);
  const shown = Math.abs(ore * 10 - tenths) < 1e-6 ? tenths / 10 : Math.round(ore);
  return `${shown.toLocaleString("en-GB")} Ore`;
}

// What the platform costs per day of the run, in cents. 30000 / 80 = 375.
export function platformCentsPerDay(): number {
  return Math.round(PLATFORM_BUDGET_CENTS / RUN_DAYS);
}

// ---- The inputs ----

// One shape for the sample and for the live database (lib/platform/budget-data.ts liveBudgetData), so the page does the same sums on
// both. Cancelled orders are left out before they get here.
//   BudgetBuilder: a builder's Ore not yet spent (never below zero) and the biggest discount they could get today (bestDiscountPercent).
//   BudgetOrder: open until its items are bought; paidOre is what the builder paid, baseOre the items before their discount.
export type BudgetBuilder = { balanceOre: number; bestDiscountPercent: number };
export type BudgetOrder = { open: boolean; placedAt: Date; paidOre: number; baseOre: number };
export type BudgetTrackRow = { track: Track; hours: number; builders: number };
// Reviewer pay: Ore owed for verdicts and not paid out yet (pending), and Ore paid out so far. Cancelled payouts count for neither.
export type BudgetReviewerPay = { pendingOre: number; paidOre: number };
// approvedHours is every credited hour, each counted once, with or without a track.
// salePercent is the shop-wide sale running when the figures were read (0 when none); each builder's bestDiscountPercent includes it.
// One reviewer's payouts, paid and still owed (cancelled ones left out).
export type BudgetReviewer = { id: string; name: string; paidOre: number; pendingOre: number; paidCount: number; pendingCount: number };
export type BudgetData = { live: boolean; readAt: Date; builders: BudgetBuilder[]; orders: BudgetOrder[]; tracks: BudgetTrackRow[]; approvedHours: number; reviewerPay: BudgetReviewerPay; reviewers: BudgetReviewer[]; salePercent: number };

// ---- The sample ----

export type BuilderBalance = { handle: string; earned: number; spent: number; balance: number };

// Ore earned from approved hours, less what the builder's orders cost at their own level discount. A balance below zero is shown as
// zero and not taken from anyone else's, as Pixl treats negative wallets.
export function builderBalances(players: readonly Player[] = PLAYERS, orders: readonly FulfilmentOrder[] = FULFILMENT_ORDERS): BuilderBalance[] {
  return players
    .map((player) => {
      const earned = approvedTotal(player) * ORE_PER_HOUR;
      const spent = orders.filter((order) => order.buyer === player.handle && !isCancelled(order)).reduce((sum, order) => sum + oreTotal(order), 0);
      return { handle: player.handle, earned, spent, balance: Math.max(0, earned - spent) };
    })
    .sort((a, b) => b.balance - a.balance || a.handle.localeCompare(b.handle));
}

// A cancelled order never cost anything, whatever else the pipeline holds.
const isCancelled = (order: Pick<FulfilmentOrder, "status">) => (order.status as string) === "cancelled";

// Pixl reserves orders that are pending or ordered and counts the rest as fulfilled (credited, shipped, done). The same cut here:
// an order that is New or Claimed has not had its cost recorded yet, so it stays reserved; Packed, Shipped and Delivered orders
// have, and a Cancelled one is out.
const RESERVED_STATUSES = new Set<string>(["new", "claimed"]);
export function openOrdersToBuy(orders: readonly FulfilmentOrder[] = FULFILMENT_ORDERS): FulfilmentOrder[] {
  return orders.filter((order) => RESERVED_STATUSES.has(order.status));
}

// The invented builders and orders in the BudgetData shape. Nothing is spent from the sample requisitions, so each builder holds all
// they have earned.
export function sampleBudgetData(players: readonly Player[] = PLAYERS, orders: readonly FulfilmentOrder[] = FULFILMENT_ORDERS): BudgetData {
  const balance = new Map(builderBalances(players, orders).map((row) => [row.handle, row.balance]));
  return {
    live: false,
    readAt: new Date(SAMPLE_NOW),
    builders: players.map((player) => ({
      balanceOre: balance.get(player.handle) ?? 0,
      bestDiscountPercent: bestDiscountPercent(player.approved, requisitionsAvailable(requisitionsEarned(player.approved))),
    })),
    orders: orders
      .filter((order) => !isCancelled(order))
      .map((order) => ({ open: RESERVED_STATUSES.has(order.status), placedAt: new Date(SAMPLE_NOW - order.placedHoursAgo * 3_600_000), paidOre: oreTotal(order), baseOre: Math.max(baseOreTotal(order), oreTotal(order)) })),
    tracks: hoursByTrack(players),
    approvedHours: hoursByTrack(players).reduce((sum, row) => sum + row.hours, 0),
    // The sample has no review payouts (the Pay page's sample reviewers are counts only).
    reviewerPay: { pendingOre: 0, paidOre: 0 },
    reviewers: [],
    salePercent: 0,
  };
}

// ---- What is still owed ----

// Three figures for each line. cents is the plain rate. maxCents is the most it can cost: a balance spent in the builder's best track
// at their biggest discount today (bestDiscountPercent), so 1 / (1 - discount) times its plain value. expectedCents applies the
// discount builders actually got on past orders (discountRatio). An open order already has its items: all three are their price before
// the discount, whatever the builder paid (owner, 21 Dec 2026).
export type ReserveLine = { id: "balances" | "open-orders" | "reviewer-pay"; label: string; note: string; ore: number; cents: number; expectedCents: number; maxCents: number };

export type Reserves = { lines: ReserveLine[]; totalOre: number; totalCents: number; totalExpectedCents: number; totalMaxCents: number; discountRatio: number };

// What cents of Ore buys at a discount: cents / (1 - percent), with the percent held to the cap.
export function costAtDiscount(cents: number, percent: number): number {
  const off = Math.min(DISCOUNT_CAP_PERCENT, Math.max(0, percent));
  return Math.round((cents * 100) / (100 - off));
}

// How much more the items cost than the Ore paid for them, over every order so far: 1 means no discount was used, 1.25 means the
// items were worth a quarter more than the Ore. With no orders yet it is 1.
export function discountRatio(orders: readonly BudgetOrder[]): number {
  const paid = orders.reduce((sum, order) => sum + order.paidOre, 0);
  const base = orders.reduce((sum, order) => sum + Math.max(order.baseOre, order.paidOre), 0);
  return paid > 0 ? base / paid : 1;
}

// The two lines Pixl reserves for builders: what they hold and have not spent, and the cost of orders not yet bought. Bought, shipped
// and delivered orders are not reserved: their Ore was spent. The third line is reviewer pay owed and not paid out yet, at the
// internal rate with no discount. Each line is counted once.
export function reserves(data: BudgetData): Reserves {
  const held = data.builders.filter((builder) => builder.balanceOre > 0);
  const balanceOre = held.reduce((sum, builder) => sum + builder.balanceOre, 0);
  const balanceCents = oreCents(balanceOre);
  const balanceMax = held.reduce((sum, builder) => sum + costAtDiscount(oreCents(builder.balanceOre), builder.bestDiscountPercent), 0);
  const ratio = discountRatio(data.orders);
  const open = data.orders.filter((order) => order.open);
  const openCents = oreCents(open.reduce((sum, order) => sum + Math.max(order.baseOre, order.paidOre), 0));
  const lines: ReserveLine[] = [
    {
      id: "balances",
      label: "Builders' Ore balances",
      note: `Ore earned and not spent yet, held by ${held.length === 1 ? "1 builder" : `${held.length} builders`}. At most prices each balance at that builder's biggest discount today${data.salePercent > 0 ? `, with the ${data.salePercent}% shop-wide sale on top` : ""}. Expected uses the discount builders got on past orders.`,
      ore: balanceOre,
      cents: balanceCents,
      expectedCents: Math.min(balanceMax, Math.max(balanceCents, Math.round(balanceCents * ratio))),
      maxCents: balanceMax,
    },
    {
      id: "open-orders",
      label: "Orders not yet bought",
      note: `${open.length === 1 ? "1 order" : `${open.length} orders`} whose items have not been bought yet, priced before the builders' discounts.`,
      ore: open.reduce((sum, order) => sum + order.paidOre, 0),
      cents: openCents,
      expectedCents: openCents,
      maxCents: openCents,
    },
    {
      id: "reviewer-pay",
      label: "Reviewer pay not paid out",
      note: `Ore owed to reviewers for their verdicts and not paid out yet. ${formatOre(data.reviewerPay.paidOre)} has been paid out so far.`,
      ore: data.reviewerPay.pendingOre,
      cents: oreCents(data.reviewerPay.pendingOre),
      expectedCents: oreCents(data.reviewerPay.pendingOre),
      maxCents: oreCents(data.reviewerPay.pendingOre),
    },
  ];
  const sum = (key: "ore" | "cents" | "expectedCents" | "maxCents") => lines.reduce((total, line) => total + line[key], 0);
  return { lines, totalOre: sum("ore"), totalCents: sum("cents"), totalExpectedCents: sum("expectedCents"), totalMaxCents: sum("maxCents"), discountRatio: ratio };
}

// ---- Expected funding ----

// What approved hours should bring in once shipped to Unified, against what may still be paid (reserves, at most) and the items on
// orders already bought (before discounts; supplier cost is not recorded). Open orders are in the reserves, so they are not counted
// again. The platform budget is a different cost and is not taken off. leftCents is an estimate and can be below zero.
export type FundingEstimate = { hours: number; fundingCents: number; owedCents: number; pastOrderCents: number; leftCents: number };

export function fundingEstimate(data: BudgetData): FundingEstimate {
  const fundingCents = Math.round(data.approvedHours * UNIFIED_FUNDING_CENTS_PER_HOUR);
  const owedCents = reserves(data).totalMaxCents;
  const pastOrderCents = oreCents(data.orders.filter((order) => !order.open).reduce((sum, order) => sum + Math.max(order.baseOre, order.paidOre), 0));
  return { hours: data.approvedHours, fundingCents, owedCents, pastOrderCents, leftCents: fundingCents - owedCents - pastOrderCents };
}

// ---- Orders over time ----

export type MonthRow = { month: string; orders: number; ore: number; cents: number; share: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Orders placed in each month, newest month first. ore is what the builders paid; cents is what the items cost before their discounts.
// share is the bar against the busiest month.
export function ordersByMonth(orders: readonly BudgetOrder[]): MonthRow[] {
  const months = new Map<number, { label: string; orders: number; ore: number; base: number }>();
  for (const order of orders) {
    const date = order.placedAt;
    const key = date.getUTCFullYear() * 12 + date.getUTCMonth();
    const row = months.get(key) ?? { label: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, orders: 0, ore: 0, base: 0 };
    row.orders += 1;
    row.ore += order.paidOre;
    row.base += Math.max(order.baseOre, order.paidOre);
    months.set(key, row);
  }
  const rows = [...months.entries()].sort((a, b) => b[0] - a[0]).map(([, row]) => row);
  const busiest = Math.max(0, ...rows.map((row) => row.ore));
  return rows.map((row) => ({ month: row.label, orders: row.orders, ore: row.ore, cents: oreCents(row.base), share: busiest === 0 ? 0 : Math.round((row.ore / busiest) * 100) }));
}

// Orders in seven-day groups ending at now, oldest first, from the week of the first order and never fewer than four. cents is the item
// cost before discounts, as in ordersByMonth. No orders gives no weeks.
export type WeekRow = { from: Date; to: Date; orders: number; ore: number; cents: number };

export function ordersByWeek(orders: readonly BudgetOrder[], now: Date): WeekRow[] {
  if (!orders.length) return [];
  const week = 7 * 86_400_000;
  const age = (order: BudgetOrder) => Math.max(0, Math.floor((now.getTime() - order.placedAt.getTime()) / week));
  const count = Math.max(4, 1 + Math.max(...orders.map(age)));
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const mine = orders.filter((order) => age(order) === back);
    return {
      from: new Date(now.getTime() - (back + 1) * week + 86_400_000),
      to: new Date(now.getTime() - back * week),
      orders: mine.length,
      ore: mine.reduce((sum, order) => sum + order.paidOre, 0),
      cents: oreCents(mine.reduce((sum, order) => sum + Math.max(order.baseOre, order.paidOre), 0)),
    };
  });
}

// ---- Ore by track ----

// Approved hours in each track across the players, and how many of them have hours in it.
export function hoursByTrack(players: readonly Pick<Player, "approved">[] = PLAYERS): BudgetTrackRow[] {
  return TRACKS.map((track) => ({ track, hours: players.reduce((sum, player) => sum + player.approved[track], 0), builders: players.filter((player) => player.approved[track] > 0).length }));
}

export type TrackOreRow = { track: Track; builders: number; hours: number; ore: number; cents: number; share: number };

// Ore builders earned in each track: approved hours at 10 Ore an hour. Reviewer pay is not tied to a track, so it is a reserve line
// (reserves) and not a row here.
export function oreByTrack(tracks: readonly BudgetTrackRow[]): TrackOreRow[] {
  const rows = TRACKS.map((track) => {
    const row = tracks.find((item) => item.track === track) ?? { track, hours: 0, builders: 0 };
    const ore = Math.round(row.hours * ORE_PER_HOUR);
    return { track, builders: row.builders, hours: row.hours, ore, cents: oreCents(ore) };
  });
  const busiest = Math.max(0, ...rows.map((row) => row.ore));
  return rows.map((row) => ({ ...row, share: busiest === 0 ? 0 : Math.round((row.ore / busiest) * 100) }));
}
