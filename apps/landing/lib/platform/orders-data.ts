// Shop orders in the database. Server only (uses the database). The rules are in shop-rules.ts; this file runs them in transactions.
//   placeOrder({ personId, requestKey?, lines, useRequisition?, region? }) -> PlaceResult; a repeated key returns the first order; after the commit, queues fulfiller order alerts
//                                                                        (bot/order-alerts-data.ts; off unless LOADOUT_ORDER_ALERTS is "on")
//   orderForRequest(db(), { personId, requestKey })                      the order an earlier submit of the same form made, or null
//   cancelOrder(orderId, personId)                                        buyer: placed and unclaimed only; restocks and refunds the total
//   listOrdersFor(personId) / orderForPerson(personId, id)               the buyer's rows; tracking is on each shipped row
//   isActivePerson(personId)                                             false for a missing or banned person
//
// Staff transitions. Each one runs in one transaction, locks the order row, checks the claim and the role-aware own-order rule, moves the status
// with a compare-and-set (updateMany where status = the status it read), and writes one audit row inside the same transaction.
//   resolveOrderId(ref)                                                  "LO-1101" (any case) or the row id -> { id, number } | null
//   packOrder(orderId, fulfillerId, { supplier?, costCents })            placed -> packed; the open claim holder only; refused over budget
//                                                                        above the amount an owner or lead approved (checkOrderedCost)
//   shipOrder(orderId, fulfillerId, { trackingNumber, carrier?, supplier?, costCents? })
//                                                                        packed -> shipped; claim holder only; no self-payout
//   advanceOrder(orderId, actorId, "delivered")                          owner: shipped -> delivered. Other steps have their own functions.
//   cancelOrderAsStaff(orderId, actorId, expectedStatus, reason)         owner: placed or packed -> cancelled; restocks; refunds through the
//                                                                        ledger; the buyer reads the reason
//   sendDelivery(orderId, actorId, { value, note?, costCents? })         a no-parcel order: placed or packed -> delivered with a sealed
//                                                                        link or code; claim holder only; 1 Ore payout
//   markSentElsewhere(orderIds, actorId, note)                           owner: no-parcel orders sent outside LOADOUT -> delivered, in bulk;
//                                                                        another fulfiller's claimed orders are skipped with a reason
//   replaceDelivery(orderId, actorId, { value, note?, reason })          owner: corrects a sent link or code
//   unfulfilOrder(orderId, actorId, reason)                              owner: shipped or delivered -> placed again; the payout stays
//   flagOrder / clearOrderFlag(orderId, actorId, reason, approvedCents)  over-budget flag, kept as order status events
//   updateShipmentInfo(orderId, actorId, { expectedStatus, ... })        owner: corrects tracking, carrier, supplier, cost after packing
//
// Approved hours and spent requisitions are read from persisted project/order data in the placement transaction, never supplied
// by the caller. Prices are always re-read from the catalog: a line's price is never taken from the client. The total the client
// confirmed is only compared with that price, and a difference refuses the order.
//
// Caller checks: the staff functions take the actor id from the server session, never from form input. The actor is checked against the
// claim (fulfiller functions) and the owner role is checked by the action that calls the owner functions.
//
// Storage notes: shipTo holds the buyer's sealed address (ship-to.ts) until delivered or cancelled; the real cost is written to the audit row only; older grant orders keep their
// reference as the tracking number with the carrier "Grant"; flags are OrderStatusEvent rows with status "flagged" or "flag_cleared".
//
// Concurrency: each placement and cancellation first locks the Person row, so one person's balance check and ledger debit cannot
// interleave with another order from them. Staff transitions lock the ShopOrder row. Stock is taken with a guarded update (stock >=
// quantity) that must match exactly one row. An order number that collides with a concurrent insert fails the unique index; the
// transaction is retried, and nothing from it is kept.
import { holdsDeskRole } from "./fulfilment-data";
import type { Prisma } from "../generated/prisma/client";
import { queueOrderAlerts } from "./bot/order-alerts-data";
import { BANNED_BUYER_MESSAGE, bannedSendBlocked } from "./banned-buyer";
import { checkReason, recordAudit } from "./audit";
import { approvedSpendCents, budgetOreOf, checkOrderedCost } from "./fulfilment-desk";
import { db } from "./db";
import { fulfilmentCancelled, fulfilmentPaid, orderUpdate } from "./notices";
import { creditStaffPay, oreOf } from "./staff-pay";
import { getEarnedShopProgress } from "./earned-shop-progress";
import { checkDelivery, DELIVERY_NOTE_MAX, openDelivery, sealDelivery } from "./delivery-code";
import { REVIEWER_GRANT } from "./food-grant";
import { foodGrantStatus } from "./food-grant-data";
import { balances, checkLedgerEntry, shownAmount, type LedgerKind } from "./ledger";
import type { OrderStatus } from "./orders";
import type { Track } from "./progress";
import { requisitionsAvailable, requisitionsEarned } from "./requisitions";
import { shopItemById } from "./shop";
import {
  CHANGED_MESSAGE,
  checkAdvance,
  checkCancel,
  checkCostCents,
  checkFlaggable,
  checkRegion,
  checkShipment,
  checkShipmentEdit,
  checkStaffCancel,
  FLAG_CLEARED_STATUS,
  FLAG_STATUS,
  fulfilmentPayoutTenths,
  canFulfilOwnOrder,
  canReceiveFulfilmentPayout,
  isFlaggedFromEvents,
  itemCountOf,
  mergeRequestLines,
  nextOrderNumber,
  OWN_ORDER_MESSAGE,
  orderRowFromDb,
  priceOrder,
  shopItemFromRow,
  stockNeeds,
  UNFULFILLED_STATUS,
  type MergedLine,
  type OrderRefusal,
  type OrderRequestLine,
  type OrderRow,
  type PricingItem,
} from "./shop-rules";

export type Result = { ok: true } | { ok: false; message: string; code?: string };

export type PlaceInput = {
  personId: string;
  requestKey?: string;
  lines: readonly OrderRequestLine[];
  useRequisition?: Track;
  // The total the buyer confirmed. Checkout refuses with "price_changed" when its own total differs.
  expectedTotalOre?: number;
  region?: string | null;
  // The sealed Hack Club Auth address from the buyer's own session (ship-to.ts), or null. Stored as is; never read here.
  shipTo?: string | null;
  // The buyer's note to the fulfiller, up to ORDER_NOTE_MAX characters.
  note?: unknown;
};

export const ORDER_NOTE_MAX = 300;

export type PlaceResult = { ok: true; orderId: string; number: string; totalOre: number } | { ok: false; refusal: OrderRefusal };

// Thrown inside a transaction to roll it back, then turned into a refusal outside it.
class Refused extends Error {
  constructor(readonly refusal: OrderRefusal) {
    super(refusal.message);
  }
}

const MAX_ATTEMPTS = 3;
const no = (code: string, message: string): Result => ({ ok: false, code, message });

export async function isActivePerson(personId: string): Promise<boolean> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  return Boolean(person) && !person?.bannedAt;
}

// Locks one Person row for the rest of the transaction.
export async function lockPerson(tx: Prisma.TransactionClient, personId: string): Promise<{ bannedAt: Date | null } | null> {
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
  return tx.person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
}

// Locks one order row and reads what the staff transitions need. Null when the order does not exist.
async function lockedOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.shopOrder.findUnique({
    where: { id: orderId },
    select: { number: true, status: true, personId: true, totalOre: true, lines: { select: { itemId: true, option: true, quantity: true, baseUnitOre: true, item: { select: { baseOre: true } } } } },
  });
}

async function hasOpenClaim(tx: Prisma.TransactionClient, orderId: string, fulfillerId: string): Promise<boolean> {
  return (await tx.fulfillmentCommitment.count({ where: { orderId, fulfillerId, doneAt: null } })) > 0;
}

// Whether the order is flagged over budget now. Read inside the caller's transaction, after the order row is locked: flagOrder takes
// the same lock, so a flag cannot land between this read and the caller's status write.
async function isFlagged(tx: Prisma.TransactionClient, orderId: string): Promise<boolean> {
  const events = await tx.orderStatusEvent.findMany({ where: { orderId, status: { in: [FLAG_STATUS, FLAG_CLEARED_STATUS] } }, select: { status: true, at: true } });
  return isFlaggedFromEvents(events);
}

// Appends one confirmed ledger entry. checkLedgerEntry validates the sign and the kind before the write.
export async function appendLedger(tx: Prisma.TransactionClient, personId: string, input: { amountOre: number; kind: LedgerKind; reason: string }): Promise<void> {
  const entry = checkLedgerEntry({ amountOre: input.amountOre, status: "confirmed", kind: input.kind, reason: input.reason });
  if (!entry.ok) throw new Error(entry.message);
  await tx.ledgerEntry.create({
    data: {
      personId,
      amountOre: entry.entry.amountOre,
      status: entry.entry.status,
      kind: entry.entry.kind,
      reason: entry.entry.reason,
      confirmedAt: new Date(),
    },
  });
}

// Closes the fulfiller's open claim on an order once the order has left their hands.
// The events the over-budget check reads: flags, approvals with their amount, and undone shipments.
async function spendEvents(tx: Prisma.TransactionClient, orderId: string) {
  return tx.orderStatusEvent.findMany({ where: { orderId, status: { in: [FLAG_STATUS, FLAG_CLEARED_STATUS, UNFULFILLED_STATUS] } }, select: { status: true, at: true, approvedCents: true } });
}

async function closeClaim(tx: Prisma.TransactionClient, orderId: string, fulfillerId: string, at: Date): Promise<void> {
  await tx.fulfillmentCommitment.updateMany({ where: { orderId, fulfillerId, doneAt: null }, data: { doneAt: at } });
}

export async function placeOrder(input: PlaceInput): Promise<PlaceResult> {
  const request = mergeRequestLines(input.lines);
  if (!request.ok) return request;
  const region = checkRegion(input.region);
  if (!region.ok) return region;
  if (typeof input.note === "string" && input.note.trim().length > ORDER_NOTE_MAX) {
    return { ok: false, refusal: { code: "bad_note", message: `Keep the note to the fulfiller under ${ORDER_NOTE_MAX} characters.` } };
  }

  const result = await placeWithRetries(input, request.value, region.value);
  // After the commit. The alerts never fail the order: queueOrderAlerts catches its own errors.
  if (result.ok) await queueOrderAlerts(result.orderId, input.personId);
  return result;
}

// Every order takes the order-number lock in turn and each holds its connection while it waits, so a burst queues for a connection
// too. maxWait is that wait: Prisma's default of 2 seconds refused orders that only had to stand in line.
const ORDER_TRANSACTION = { maxWait: 15_000, timeout: 15_000 } as const;

async function placeWithRetries(input: PlaceInput, lines: readonly MergedLine[], region: string | null): Promise<PlaceResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const placed = await db().$transaction((tx) => placeInTx(tx, input, lines, region), ORDER_TRANSACTION);
      return { ok: true, ...placed };
    } catch (error) {
      if (error instanceof Refused) return { ok: false, refusal: error.refusal };
      if (isUniqueViolation(error)) {
        const existing = await orderForRequest(db(), input);
        if (existing) return { ok: true, ...existing };
        if (attempt < MAX_ATTEMPTS) continue;
      }
      throw error;
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

// The order an earlier submit of the same form already made.
export async function orderForRequest(client: Pick<Prisma.TransactionClient, "shopOrder">, input: Pick<PlaceInput, "personId" | "requestKey">) {
  if (!input.requestKey) return null;
  const order = await client.shopOrder.findUnique({
    where: { personId_requestKey: { personId: input.personId, requestKey: input.requestKey } },
    select: { id: true, number: true, totalOre: true },
  });
  return order ? { orderId: order.id, number: order.number, totalOre: order.totalOre } : null;
}

async function placeInTx(
  tx: Prisma.TransactionClient,
  input: PlaceInput,
  lines: readonly MergedLine[],
  region: string | null,
): Promise<{ orderId: string; number: string; totalOre: number }> {
  const person = await lockPerson(tx, input.personId);
  if (!person || person.bannedAt) throw new Refused({ code: "person_unavailable", message: "This account cannot order right now." });

  const existing = await orderForRequest(tx, input);
  if (existing) return existing;

  const rows = await tx.shopItem.findMany({ where: { id: { in: lines.map((line) => line.itemId) } }, include: { stock: true } });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items: PricingItem[] = lines.map((line) => {
    const row = byId.get(line.itemId);
    // Another person's personal item and a deleted item are the same as no item.
    if (!row || row.deletedAt || (row.reservedForId && row.reservedForId !== input.personId)) {
      throw new Refused({ code: "unknown_item", message: "That item is not in the shop.", itemId: line.itemId });
    }
    const stock = row.stock.find((entry) => entry.option === line.option);
    return {
      item: shopItemFromRow(row, shopItemById(row.id)),
      option: line.option,
      quantity: line.quantity,
      stock: stock ? stock.stock : null,
      active: row.active,
    };
  });

  // A personal item is bought once: one unit, and no other order of theirs for it that still stands.
  for (const row of rows.filter((entry) => entry.reservedForId)) {
    const quantity = lines.filter((line) => line.itemId === row.id).reduce((sum, line) => sum + line.quantity, 0);
    const bought = await tx.shopOrderLine.count({ where: { itemId: row.id, order: { personId: input.personId, status: { not: "cancelled" } } } });
    if (quantity > 1 || bought > 0) throw new Refused({ code: "bad_quantity", message: `${row.name} can be bought once.`, itemId: row.id });
  }

  // The Reviewer Food Grant needs an unused earned grant. The buyer's row is locked above, so a parallel order waits and then
  // counts this one. Someone who never earned it is told what they would be told for any unknown item.
  const grantUnits = lines.filter((line) => line.itemId === REVIEWER_GRANT.id).reduce((sum, line) => sum + line.quantity, 0);
  if (grantUnits > 0) {
    const grants = await foodGrantStatus(input.personId, tx);
    if (grants.earned === 0) throw new Refused({ code: "unknown_item", message: "That item is not in the shop.", itemId: REVIEWER_GRANT.id });
    if (grantUnits > grants.available) {
      const message = grants.available === 0 ? "You have no food grant left to use." : `You have ${grants.available} food grant${grants.available === 1 ? "" : "s"} to use.`;
      throw new Refused({ code: "locked", message, itemId: REVIEWER_GRANT.id });
    }
  }

  const { approved, usedRequisitions, sale } = await getEarnedShopProgress(input.personId, tx);
  const available = requisitionsAvailable(requisitionsEarned(approved), usedRequisitions);

  const groups = await tx.ledgerEntry.groupBy({ by: ["status"], where: { personId: input.personId }, _sum: { amountOre: true, partTenths: true } });
  const confirmedOre = balances(groups.map((group) => ({ status: group.status, amountOre: group._sum.amountOre ?? 0 }))).confirmed;

  const heldOre = balances(groups.map((group) => ({ status: group.status, amountOre: shownAmount(group._sum) }))).confirmed;
  const priced = priceOrder({ items, approved, available, requisitionTrack: input.useRequisition ?? null, confirmedOre, heldOre, salePercent: sale, expectedTotalOre: input.expectedTotalOre });
  if (!priced.ok) throw new Refused(priced.refusal);

  for (const need of stockNeeds(priced.value.lines)) {
    const taken = await tx.shopOptionStock.updateMany({
      where: { itemId: need.itemId, option: need.option, stock: { gte: need.quantity } },
      data: { stock: { decrement: need.quantity } },
    });
    if (taken.count !== 1) throw new Refused({ code: "out_of_stock", message: "That item just sold out.", itemId: need.itemId });
  }

  // The highest existing number is read in the database, not every order number into memory for each placement (L10).
  // Different buyers can reach this point at once, so reserve the next number while holding a transaction-scoped lock.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"loadout:shop-order-number"}))`;
  const [{ top }] = await tx.$queryRaw<{ top: bigint | null }[]>`
    SELECT MAX(CAST(SUBSTRING("number" FROM '^LO-([0-9]+)$') AS BIGINT)) AS top FROM "ShopOrder"`;
  const number = nextOrderNumber(top === null ? [] : [`LO-${top.toString()}`]);
  const now = new Date();
  // Nothing is posted for a no-parcel order, so no address is kept for it.
  const noParcel = rows.every((row) => row.delivery === "digital");
  const note = typeof input.note === "string" ? input.note.trim() : "";

  const order = await tx.shopOrder.create({
    data: {
      number,
      personId: input.personId,
      ...(input.requestKey ? { requestKey: input.requestKey } : {}),
      status: "placed",
      totalOre: priced.value.totalOre,
      region,
      ...(input.shipTo && !noParcel ? { shipTo: input.shipTo } : {}),
      ...(note ? { note } : {}),
      lines: {
        create: priced.value.lines.map((line) => ({ itemId: line.itemId, option: line.option, quantity: line.quantity, unitOre: line.unitOre, baseUnitOre: line.baseUnitOre })),
      },
      events: { create: { status: "placed", actorId: input.personId, at: now } },
      ...(priced.value.requisitionTrack
        ? { requisitions: { create: { personId: input.personId, track: priced.value.requisitionTrack, itemId: priced.value.lines.find((line) => line.requisition)?.itemId, savedOre: priced.value.requisitionSavedOre } } }
        : {}),
    },
    select: { id: true, number: true, totalOre: true },
  });

  await appendLedger(tx, input.personId, { amountOre: -order.totalOre, kind: "shop_purchase", reason: `Order ${number}` });

  await recordAudit(tx, {
    actorId: input.personId,
    action: "shop.order.placed",
    targetType: "ShopOrder",
    targetId: order.id,
    reason: `Placed order ${number}.`,
    after: {
      number,
      totalOre: order.totalOre,
      requisition: priced.value.requisitionTrack ?? "none",
      lines: priced.value.lines.map((line) => ({ itemId: line.itemId, option: line.option, quantity: line.quantity, unitOre: line.unitOre, baseUnitOre: line.baseUnitOre })),
    },
  });

  return { orderId: order.id, number: order.number, totalOre: order.totalOre };
}

// Resolves the reference a form posts: an order number ("LO-1101", any case) or the row id. Null when there is no such order.
export async function resolveOrderId(ref: string): Promise<{ id: string; number: string } | null> {
  const text = ref.trim();
  if (!text) return null;
  const number = text.toUpperCase();
  const or: Prisma.ShopOrderWhereInput[] = [{ id: text }];
  if (/^LO-\d+$/.test(number)) or.push({ number });
  return db().shopOrder.findFirst({ where: { OR: or }, select: { id: true, number: true } });
}

// Owner or fulfilment lead: shipped -> delivered. A lead passes isOwner false, so they cannot deliver their own order. Packing and shipping have their own functions, because they check the claim and record the shipment.
export async function advanceOrder(orderId: string, actorId: string, next: OrderStatus, isOwner: boolean): Promise<Result> {
  if (next !== "delivered") return no("use_action", "Pack and ship orders with their own actions, so the claim and the tracking are recorded.");
  const result = await db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (!canFulfilOwnOrder(actorId, order.personId, isOwner)) return no("own_order", OWN_ORDER_MESSAGE);
    const verdict = checkAdvance(order.status, next);
    if (!verdict.ok) return no("wrong_status", verdict.message);

    // Delivered is the end of the order's life on the desk, so the buyer's address goes in the same write (ship-to.ts).
    const moved = await tx.shopOrder.updateMany({ where: { id: orderId, status: order.status }, data: { status: next, shipTo: null, note: null } });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    await tx.orderStatusEvent.create({ data: { orderId, status: next, actorId } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.advanced",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Order ${order.number} moved from ${order.status} to ${next}.`,
      before: { status: order.status },
      after: { status: next },
    });
    return { ok: true };
  });
  if (result.ok) await orderUpdate(orderId, "delivered");
  return result;
}

// Claimed -> packed. Only the fulfiller holding the open claim can pack, and not while the order is flagged over budget. The supplier
// (where it was bought) is recorded on the order; the real cost goes in the audit row.
export async function packOrder(
  orderId: string,
  fulfillerId: string,
  input: { supplier?: unknown; costCents: unknown },
  isOwner: boolean,
): Promise<Result> {
  const cost = checkCostCents(input.costCents);
  if (!cost.ok) return no("cost_required", cost.message);
  const supplier = checkShipmentEdit({ supplier: input.supplier ?? "" });
  if (!supplier.ok) return no("bad_supplier", supplier.message);
  const supplierName = supplier.value.supplier ?? null;

  const result = await db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (!canFulfilOwnOrder(fulfillerId, order.personId, isOwner)) return no("own_order", OWN_ORDER_MESSAGE);
    if (!(await hasOpenClaim(tx, orderId, fulfillerId))) return no("not_claimer", "Only the fulfiller who claimed this order can pack it.");
    if (await bannedSendBlocked(tx, "shop", orderId, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
    const events = await spendEvents(tx, orderId);
    // The over-budget check (fulfilment-desk.ts): above the budget only up to the approved amount, and never while flagged.
    const budget = checkOrderedCost({ costCents: cost.value, budgetOre: budgetOreOf(order.lines, order.totalOre), flagged: isFlaggedFromEvents(events), approvedCents: approvedSpendCents(events) });
    if (!budget.ok) return no(budget.code, budget.message);
    const verdict = checkAdvance(order.status, "packed");
    if (!verdict.ok) return no("wrong_status", verdict.message);

    const moved = await tx.shopOrder.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: "packed", ...(supplierName ? { supplier: supplierName } : {}) },
    });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    await tx.orderStatusEvent.create({ data: { orderId, status: "packed", actorId: fulfillerId } });
    await recordAudit(tx, {
      actorId: fulfillerId,
      action: "shop.order.packed",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Order ${order.number} packed.`,
      before: { status: order.status },
      after: { status: "packed", supplier: supplierName, costCents: cost.value },
    });
    return { ok: true };
  });
  if (result.ok) await orderUpdate(orderId, "ordered");
  return result;
}

// Packed -> shipped. The claim holder records the tracking number (required), the carrier and the supplier. Eligible fulfillers get
// the shipment payout (1.5 Ore per order) in the same transaction; nobody is paid for fulfilling their own order. The compare-and-set
// on the status stops a double ship from paying twice.
export async function shipOrder(
  orderId: string,
  actorId: string,
  input: { trackingNumber: unknown; carrier?: unknown; supplier?: unknown; costCents?: unknown },
  isOwner: boolean,
): Promise<Result> {
  const checked = checkShipment(input);
  if (!checked.ok) return no("bad_shipment", checked.message);
  const shipment = checked.value;
  const cost = input.costCents === undefined ? { ok: true as const, value: null } : checkCostCents(input.costCents);
  if (!cost.ok) return no("bad_cost", cost.message);

  let paid = null as { number: string; ore: number } | null;
  const result = await db().$transaction(async (tx): Promise<Result> => {
    // The payout row below locks the fulfiller's Person row through its foreign key. Taking that lock before the order's keeps
    // the Person-then-row order every other path uses, so a team verdict holding the fulfiller and a staff cancel holding the
    // buyer cannot wait on this transaction in a cycle.
    await lockPerson(tx, actorId);
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (!canFulfilOwnOrder(actorId, order.personId, isOwner)) return no("own_order", OWN_ORDER_MESSAGE);
    if (!(await hasOpenClaim(tx, orderId, actorId))) return no("not_claimer", "Only the fulfiller who claimed this order can ship it.");
    if (await bannedSendBlocked(tx, "shop", orderId, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
    // No tracking number is invented for something that was never posted.
    if (await hasOnlyNoParcelLines(tx, orderId)) return no("no_parcel", "Nothing is posted for this order. Send the link or code instead.");
    // A packed order can still be flagged (checkFlaggable), so the flag is checked again here: a flagged order is not shipped and
    // its fulfiller is not paid until an owner clears the flag.
    if (await isFlagged(tx, orderId)) return no("flagged", "This order is flagged over budget. An owner must clear the flag before it is shipped.");
    const verdict = checkAdvance(order.status, "shipped");
    if (!verdict.ok) return no("wrong_status", verdict.message);

    const moved = await tx.shopOrder.updateMany({
      where: { id: orderId, status: order.status },
      data: {
        status: "shipped",
        shippedById: actorId,
        trackingNumber: shipment.trackingNumber,
        ...(shipment.carrier ? { carrier: shipment.carrier } : {}),
        ...(shipment.supplier ? { supplier: shipment.supplier } : {}),
      },
    });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    const now = new Date();
    await tx.orderStatusEvent.create({ data: { orderId, status: "shipped", actorId, at: now } });
    await closeClaim(tx, orderId, actorId, now);

    const items = itemCountOf(order.lines);
    const tenths = canReceiveFulfilmentPayout(actorId, order.personId) ? fulfilmentPayoutTenths({ items, grant: false }) : 0;
    const payout = oreOf(tenths);
    await creditStaffPay(tx, { personId: actorId, tenths, source: "fulfilment", reason: `Shipped ${order.number}, ${items} item${items === 1 ? "" : "s"}` }, now);
    if (payout > 0) paid = { number: order.number, ore: payout };

    await recordAudit(tx, {
      actorId,
      action: "shop.order.shipped",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Order ${order.number} shipped with tracking ${shipment.trackingNumber}.`,
      before: { status: order.status },
      after: { status: "shipped", trackingNumber: shipment.trackingNumber, carrier: shipment.carrier, supplier: shipment.supplier, costCents: cost.value, payoutOre: payout },
    });
    return { ok: true };
  });
  if (result.ok) {
    await orderUpdate(orderId, "shipped");
    if (paid) await fulfilmentPaid(actorId, paid.number, paid.ore);
  }
  return result;
}

// An undone shipment leaves the order placed, but the item may already be with the buyer, so only staff may refund it.
export const SENT_CANCEL_MESSAGE = "This order was sent once, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.";
export const CLAIMED_CANCEL_MESSAGE = "Someone is already sourcing this order, so it can no longer be cancelled here. Ask the LOADOUT team in Slack.";

// A builder cancels their own order while it is placed and nobody has claimed it. Stock goes back and the stored total is refunded as a positive ledger
// entry. The requisition row stays linked to the order; availability ignores requisitions whose order is cancelled, so it can be spent again.
// A stock row that is missing would lose the units while the refund still happens. The cancel rolls back and says so instead (L11).
class StockRecordMissing extends Error {}

async function withStockCheck(run: () => Promise<Result>): Promise<Result> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StockRecordMissing) {
      return no("stock_missing", "A stock record for an item in this order is missing, so it cannot be cancelled yet. Tell the team.");
    }
    throw error;
  }
}

export async function cancelOrder(orderId: string, personId: string): Promise<Result> {
  return withStockCheck(() => cancelOrderOnce(orderId, personId));
}

async function cancelOrderOnce(orderId: string, personId: string): Promise<Result> {
  return db().$transaction(async (tx): Promise<Result> => {
    const person = await lockPerson(tx, personId);
    if (!person || person.bannedAt) return no("person_unavailable", "This account cannot change orders right now.");

    // The order row lock is the one a claim takes (commitOrder), so a claim cannot land between the check below and the cancel.
    await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.shopOrder.findFirst({ where: { id: orderId, personId }, include: { lines: true } });
    if (!order) return no("not_found", "That order does not exist.");
    const verdict = checkCancel(order.status);
    if (!verdict.ok) return no("wrong_status", verdict.message);
    if ((await tx.orderStatusEvent.count({ where: { orderId, status: UNFULFILLED_STATUS } })) > 0) return no("sent_before", SENT_CANCEL_MESSAGE);
    // A fulfiller sourcing it may already be buying it.
    if ((await tx.fulfillmentCommitment.count({ where: { orderId, doneAt: null } })) > 0) return no("claimed", CLAIMED_CANCEL_MESSAGE);

    const moved = await tx.shopOrder.updateMany({ where: { id: orderId, status: "placed" }, data: { status: "cancelled", shipTo: null, note: null } });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    for (const need of stockNeeds(order.lines)) {
      const back = await tx.shopOptionStock.updateMany({
        where: { itemId: need.itemId, option: need.option },
        data: { stock: { increment: need.quantity } },
      });
      if (back.count !== 1) throw new StockRecordMissing(need.itemId);
    }

    await appendLedger(tx, personId, { amountOre: order.totalOre, kind: "shop_refund", reason: `Refund for cancelled order ${order.number}` });

    await tx.orderStatusEvent.create({ data: { orderId, status: "cancelled", actorId: personId } });
    await recordAudit(tx, {
      actorId: personId,
      action: "shop.order.cancelled",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Cancelled order ${order.number} while it was placed.`,
      before: { status: "placed" },
      after: { status: "cancelled", refundOre: order.totalOre },
    });
    return { ok: true };
  });
}

// Owner: cancel and refund before the order ships, with a reason the buyer reads. Restocks every line, refunds the stored total through the ledger, closes any
// open claim, and refuses if the order has moved on from expectedStatus (a stale form cannot cancel a newer order).
export async function cancelOrderAsStaff(orderId: string, actorId: string, expectedStatus: string, reason: unknown): Promise<Result> {
  const checked = checkReason(reason);
  if (!checked.ok) return no("reason_required", checked.message);
  return withStockCheck(() => cancelOrderAsStaffOnce(orderId, actorId, expectedStatus, checked.reason));
}

async function cancelOrderAsStaffOnce(orderId: string, actorId: string, expectedStatus: string, reason: string): Promise<Result> {
  const target = await db().shopOrder.findUnique({ where: { id: orderId }, select: { personId: true } });
  if (!target) return no("not_found", "That order does not exist.");

  // Who to tell: the fulfiller holding the order and, once it is bought, whoever bought it.
  let fulfillers: string[] = [];
  let bought = false;
  let number = "";
  const result = await db().$transaction(async (tx): Promise<Result> => {
    await lockPerson(tx, target.personId);
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    const verdict = checkStaffCancel(order.status);
    if (!verdict.ok) return no("wrong_status", verdict.message);
    if (expectedStatus !== order.status) return no("status_changed", "The order has moved on since the form was opened. Reload and check it first.");

    const moved = await tx.shopOrder.updateMany({ where: { id: orderId, status: order.status }, data: { status: "cancelled", shipTo: null, note: null, cancelReason: reason } });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    for (const need of stockNeeds(order.lines)) {
      const back = await tx.shopOptionStock.updateMany({
        where: { itemId: need.itemId, option: need.option },
        data: { stock: { increment: need.quantity } },
      });
      if (back.count !== 1) throw new StockRecordMissing(need.itemId);
    }

    const now = new Date();
    number = order.number;
    bought = order.status === "packed";
    const holder = await tx.fulfillmentCommitment.findFirst({ where: { orderId, doneAt: null }, select: { fulfillerId: true } });
    const buyer = bought ? await tx.orderStatusEvent.findFirst({ where: { orderId, status: "packed" }, orderBy: { at: "desc" }, select: { actorId: true } }) : null;
    fulfillers = [holder?.fulfillerId, buyer?.actorId].filter((id): id is string => Boolean(id) && id !== actorId);
    await appendLedger(tx, order.personId, { amountOre: order.totalOre, kind: "shop_refund", reason: `Refund for cancelled order ${order.number}` });
    await tx.fulfillmentCommitment.updateMany({ where: { orderId, doneAt: null }, data: { doneAt: now } });
    await tx.orderStatusEvent.create({ data: { orderId, status: "cancelled", actorId, at: now } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.cancelled_by_staff",
      targetType: "ShopOrder",
      targetId: orderId,
      reason,
      before: { status: order.status },
      after: { status: "cancelled", refundOre: order.totalOre },
    });
    return { ok: true };
  });
  if (result.ok) {
    await orderUpdate(orderId, "cancelled");
    await fulfilmentCancelled(fulfillers, number, bought);
  }
  return result;
}

// Over budget: the claim holder flags the order, and it cannot be packed, shipped or granted until an owner clears the flag. The note is the audit reason.
export async function flagOrder(orderId: string, fulfillerId: string, note: unknown): Promise<Result> {
  const checked = checkReason(note);
  if (!checked.ok) return no("note_required", checked.message);

  return db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === fulfillerId) return no("own_order", OWN_ORDER_MESSAGE);
    if (!(await hasOpenClaim(tx, orderId, fulfillerId))) return no("not_claimer", "Only the fulfiller who claimed this order can flag it.");
    const verdict = checkFlaggable(order.status);
    if (!verdict.ok) return no("wrong_status", verdict.message);
    const events = await tx.orderStatusEvent.findMany({ where: { orderId, status: { in: [FLAG_STATUS, FLAG_CLEARED_STATUS] } }, select: { status: true, at: true } });
    if (isFlaggedFromEvents(events)) return no("already_flagged", "This order is already flagged.");

    await tx.orderStatusEvent.create({ data: { orderId, status: FLAG_STATUS, actorId: fulfillerId } });
    await recordAudit(tx, {
      actorId: fulfillerId,
      action: "shop.order.flagged",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: checked.reason,
      before: { flagged: false },
      after: { flagged: true },
    });
    return { ok: true };
  });
}

export const OWN_FLAG_MESSAGE = "Another owner or fulfilment lead has to approve this: you hold this order or flagged it over budget.";

// Owner or fulfilment lead (the action's guard checks the role): clears the over-budget flag so the order can be packed, shipped or
// granted, and records the most that may be spent; a purchase above it is refused and can be flagged again. Four eyes: whoever holds
// the order's claim or raised the flag cannot approve their own spending; another owner or lead does.
export async function clearOrderFlag(orderId: string, actorId: string, reason: string, approvedCents: number): Promise<Result> {
  const amount = checkCostCents(approvedCents);
  if (!amount.ok) return no("bad_amount", "Enter the most that may be spent, in US dollars.");
  return db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    const events = await tx.orderStatusEvent.findMany({ where: { orderId, status: { in: [FLAG_STATUS, FLAG_CLEARED_STATUS] } }, select: { status: true, at: true, actorId: true } });
    if (!isFlaggedFromEvents(events)) return no("not_flagged", "This order is not flagged.");
    const flaggedBy = events.filter((event) => event.status === FLAG_STATUS).reduce<{ at: Date; actorId: string | null } | null>((latest, event) => (!latest || event.at >= latest.at ? event : latest), null);
    if (flaggedBy?.actorId === actorId || (await hasOpenClaim(tx, orderId, actorId))) return no("own_flag", OWN_FLAG_MESSAGE);

    await tx.orderStatusEvent.create({ data: { orderId, status: FLAG_CLEARED_STATUS, actorId, approvedCents: amount.value } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.flag_cleared",
      targetType: "ShopOrder",
      targetId: orderId,
      reason,
      before: { flagged: true },
      after: { flagged: false, approvedCents: amount.value },
    });
    return { ok: true };
  });
}

// Owner: corrects the tracking, carrier, supplier or cost after packing. A blank field is left alone. Refuses if the order has moved on
// from expectedStatus, so a stale edit cannot overwrite a newer tracking number.
export async function updateShipmentInfo(
  orderId: string,
  actorId: string,
  input: { expectedStatus: string; trackingNumber?: unknown; carrier?: unknown; supplier?: unknown; costCents?: unknown; reason: string },
): Promise<Result> {
  const edit = checkShipmentEdit({ trackingNumber: input.trackingNumber, carrier: input.carrier, supplier: input.supplier });
  if (!edit.ok) return no("bad_shipment", edit.message);
  const cost = input.costCents === undefined || input.costCents === null ? { ok: true as const, value: null } : checkCostCents(input.costCents);
  if (!cost.ok) return no("bad_cost", cost.message);

  const result = await db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    if (!["packed", "shipped", "delivered"].includes(order.status)) return no("wrong_status", "Only a packed or shipped order has tracking to correct.");
    if (input.expectedStatus !== order.status) return no("status_changed", "The order has moved on since the form was opened. Reload and check it first.");

    const data = { ...edit.value };
    if (Object.keys(data).length > 0) {
      const moved = await tx.shopOrder.updateMany({ where: { id: orderId, status: order.status }, data });
      if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);
    }
    await recordAudit(tx, {
      actorId,
      action: "shop.order.info_updated",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: input.reason,
      before: { status: order.status },
      after: { ...edit.value, ...(cost.value === null ? {} : { costCents: cost.value }) },
    });
    return { ok: true };
  });
  // The buyer hears only about a change to what they track.
  if (result.ok && (edit.value.trackingNumber || edit.value.carrier)) await orderUpdate(orderId, "corrected");
  return result;
}

const ORDER_INCLUDE = {
  lines: { include: { item: { select: { delivery: true } } } },
  events: true,
  commitments: { where: { doneAt: null }, select: { id: true } },
} as const;

type BuyerOrder = Prisma.ShopOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

function buyerRow(row: BuyerOrder): OrderRow {
  const order = orderRowFromDb({
    ...row,
    lines: row.lines.map((line) => ({ itemId: line.itemId, option: line.option, quantity: line.quantity, unitOre: line.unitOre })),
    claimed: row.commitments.length > 0,
    noParcel: row.lines.length > 0 && row.lines.every((line) => line.item.delivery === "digital"),
  });
  return row.events.some((event) => event.status === UNFULFILLED_STATUS) ? { ...order, sentBefore: true } : order;
}

export async function listOrdersFor(personId: string): Promise<OrderRow[]> {
  if (!(await isActivePerson(personId))) return [];
  const rows = await db().shopOrder.findMany({
    where: { personId },
    include: ORDER_INCLUDE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(buyerRow);
}

// The id the pages use is the order number in lower case. A cuid is not accepted.
export async function orderForPerson(personId: string, id: string): Promise<OrderRow | null> {
  if (!(await isActivePerson(personId))) return null;
  const number = id.trim().toUpperCase();
  if (!/^LO-\d+$/.test(number)) return null;
  const row = await db().shopOrder.findFirst({ where: { personId, number }, include: ORDER_INCLUDE });
  if (!row) return null;
  // The one place a link or code is opened: the buyer's own order page.
  const delivery = openDelivery(row.deliveryCode);
  return { ...buyerRow(row), ...(delivery ? { delivery } : {}) };
}

// ---- No-parcel delivery ----

async function hasOnlyNoParcelLines(tx: Prisma.TransactionClient, orderId: string): Promise<boolean> {
  const lines = await tx.shopOrderLine.findMany({ where: { orderId }, select: { item: { select: { delivery: true } } } });
  return lines.length > 0 && lines.every((line) => line.item.delivery === "digital");
}

// The write every no-parcel delivery shares: the order is delivered at once, with no tracking number, and the address and the note go.
// Null when the order moved on. The payout is the grant rate, never for the actor's own order.
async function finishDelivery(
  tx: Prisma.TransactionClient,
  orderId: string,
  actorId: string,
  order: { number: string; status: string; personId: string },
  sealed: string,
): Promise<{ payoutOre: number } | null> {
  const moved = await tx.shopOrder.updateMany({
    where: { id: orderId, status: order.status },
    data: { status: "delivered", shippedById: actorId, shipTo: null, note: null, deliveryCode: sealed },
  });
  if (moved.count !== 1) return null;
  const now = new Date();
  await tx.orderStatusEvent.createMany({ data: [{ orderId, status: "shipped", actorId, at: now }, { orderId, status: "delivered", actorId, at: now }] });
  await tx.fulfillmentCommitment.updateMany({ where: { orderId, doneAt: null }, data: { doneAt: now } });
  const tenths = canReceiveFulfilmentPayout(actorId, order.personId) ? fulfilmentPayoutTenths({ items: 1, grant: true }) : 0;
  await creditStaffPay(tx, { personId: actorId, tenths, source: "fulfilment", reason: `Sent ${order.number}` }, now);
  return { payoutOre: oreOf(tenths) };
}

const NO_KEY_MESSAGE = "Links and codes can't be stored here: LOADOUT_PII_KEY is not set.";

// The claim holder sends a link or code. From placed (bought and sent in one step, so the cost is required and checked against the
// budget) or from packed. The value is sealed on the order; no audit row, event or notice carries it.
export async function sendDelivery(
  orderId: string,
  actorId: string,
  input: { value: unknown; note?: unknown; costCents?: number },
  isOwner: boolean,
): Promise<Result> {
  const checked = checkDelivery(input);
  if (!checked.ok) return no("bad_delivery", checked.message);
  const sealed = sealDelivery(checked.value);
  if (!sealed) return no("no_key", NO_KEY_MESSAGE);
  const cost = input.costCents === undefined ? null : checkCostCents(input.costCents);
  if (cost && !cost.ok) return no("bad_cost", cost.message);
  const costCents = cost && cost.ok ? cost.value : null;

  let paid = null as { number: string; ore: number } | null;
  const result = await db().$transaction(async (tx): Promise<Result> => {
    await lockPerson(tx, actorId);
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (!canFulfilOwnOrder(actorId, order.personId, isOwner)) return no("own_order", OWN_ORDER_MESSAGE);
    if (!(await hasOpenClaim(tx, orderId, actorId))) return no("not_claimer", "Only the fulfiller who claimed this order can send it.");
    if (await bannedSendBlocked(tx, "shop", orderId, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
    if (!(await hasOnlyNoParcelLines(tx, orderId))) return no("needs_parcel", "This order has something to post. Ship it with a tracking number.");
    if (order.status !== "placed" && order.status !== "packed") return no("wrong_status", `This order is ${order.status}, so nothing can be sent for it.`);
    const events = await spendEvents(tx, orderId);
    if (isFlaggedFromEvents(events)) return no("flagged", "This order is flagged over budget. An owner must clear the flag first.");
    if (order.status === "placed") {
      if (costCents === null) return no("cost_required", "Enter what you paid in US dollars.");
      const budget = checkOrderedCost({ costCents, budgetOre: budgetOreOf(order.lines, order.totalOre), flagged: false, approvedCents: approvedSpendCents(events) });
      if (!budget.ok) return no(budget.code, budget.message);
    }
    const done = await finishDelivery(tx, orderId, actorId, order, sealed);
    if (!done) return no("changed", CHANGED_MESSAGE);
    if (done.payoutOre > 0) paid = { number: order.number, ore: done.payoutOre };
    await recordAudit(tx, {
      actorId,
      action: "shop.order.delivery_sent",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Order ${order.number} sent without a parcel.`,
      before: { status: order.status },
      after: { status: "delivered", costCents, payoutOre: done.payoutOre },
    });
    return { ok: true };
  });
  if (result.ok) {
    await orderUpdate(orderId, "delivered");
    if (paid) await fulfilmentPaid(actorId, paid.number, paid.ore);
  }
  return result;
}

// Owner: grants and codes sent outside LOADOUT (by email from the provider, say) are marked sent in one go. The note says how they
// were sent and the buyer reads it. Every ticked order is handled. Ones that are not open no-parcel orders, flagged ones, the actor's
// own and ones another fulfiller has claimed are skipped, each with its reason.
export async function markSentElsewhere(orderIds: readonly string[], actorId: string, note: unknown): Promise<{ ok: true; sent: number; skipped: number; reasons: string[] } | { ok: false; message: string }> {
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length < 10 || text.length > DELIVERY_NOTE_MAX) return { ok: false, message: `Say how they were sent, in 10 to ${DELIVERY_NOTE_MAX} characters. The buyer reads it.` };
  const sealed = sealDelivery({ value: null, note: text });
  if (!sealed) return { ok: false, message: NO_KEY_MESSAGE };
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return { ok: false, message: "Tick at least one order." };
  let sent = 0;
  const reasons: string[] = [];
  for (const orderId of ids) {
    let paid = null as { number: string; ore: number } | null;
    // Null when it was sent, otherwise why it was left alone.
    const skip = await db().$transaction(async (tx): Promise<string | null> => {
      await lockPerson(tx, actorId);
      const order = await lockedOrder(tx, orderId);
      if (!order) return "An order: it no longer exists";
      const why = (text: string) => `${order.number}: ${text}`;
      if (order.personId === actorId) return why("your own order");
      if (order.status !== "placed" && order.status !== "packed") return why(`already ${order.status}`);
      if (!(await hasOnlyNoParcelLines(tx, orderId))) return why("has something to post");
      if (await isFlagged(tx, orderId)) return why("flagged over budget");
      if (await bannedSendBlocked(tx, "shop", orderId, order.personId)) return why("the buyer is banned");
      // The order row lock is the one a claim takes, so no claim can land after this check.
      const other = await tx.fulfillmentCommitment.findFirst({ where: { orderId, doneAt: null, fulfillerId: { not: actorId } }, select: { fulfiller: { select: { person: { select: { displayName: true } } } } } });
      if (other) return why(`claimed by ${other.fulfiller.person.displayName}`);
      const finished = await finishDelivery(tx, orderId, actorId, order, sealed);
      if (!finished) return why("it changed, try again");
      if (finished.payoutOre > 0) paid = { number: order.number, ore: finished.payoutOre };
      await recordAudit(tx, {
        actorId,
        action: "shop.order.delivery_sent",
        targetType: "ShopOrder",
        targetId: orderId,
        reason: text,
        before: { status: order.status },
        after: { status: "delivered", outsideLoadout: true, payoutOre: finished.payoutOre },
      });
      return null;
    });
    if (skip) {
      reasons.push(skip);
      continue;
    }
    sent += 1;
    await orderUpdate(orderId, "delivered");
    if (paid) await fulfilmentPaid(actorId, paid.number, paid.ore);
  }
  return { ok: true, sent, skipped: reasons.length, reasons };
}

// Owner: a sent link or code was wrong. The new one replaces it; neither is written to the audit row.
export async function replaceDelivery(orderId: string, actorId: string, input: { value: unknown; note?: unknown; reason: unknown }): Promise<Result> {
  const reason = checkReason(input.reason);
  if (!reason.ok) return no("reason_required", reason.message);
  const checked = checkDelivery(input);
  if (!checked.ok) return no("bad_delivery", checked.message);
  const sealed = sealDelivery(checked.value);
  if (!sealed) return no("no_key", NO_KEY_MESSAGE);
  let replacement: string | undefined;
  const result = await db().$transaction(async (tx): Promise<Result> => {
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    if (order.status !== "delivered" || !(await hasOnlyNoParcelLines(tx, orderId))) return no("wrong_status", "Only a sent no-parcel order has a link or code to replace.");
    if (await bannedSendBlocked(tx, "shop", orderId, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
    await tx.shopOrder.update({ where: { id: orderId }, data: { deliveryCode: sealed } });
    replacement = (await recordAudit(tx, { actorId, action: "shop.order.delivery_replaced", targetType: "ShopOrder", targetId: orderId, reason: reason.reason })).id;
    return { ok: true };
  });
  if (result.ok) await orderUpdate(orderId, "corrected", replacement);
  return result;
}

// ---- Undoing a shipment ----

// Owner: a lost or wrong parcel, or a mark made by mistake. The order goes back to placed for another attempt, and the fulfiller who
// sent it holds the claim again if they can still take orders. The order stands and is not refunded. As in Pixl (owner, 24 Dec 2026),
// the fulfiller keeps what the undone attempt paid and the next send pays again, so undoing never touches their balance. A delivered
// order's address was already erased, so it has to be asked for again.
export async function unfulfilOrder(orderId: string, actorId: string, reason: unknown): Promise<Result> {
  const checked = checkReason(reason);
  if (!checked.ok) return no("reason_required", checked.message);
  const target = await db().shopOrder.findUnique({ where: { id: orderId }, select: { shippedById: true } });
  if (!target) return no("not_found", "That order does not exist.");

  const result = await db().$transaction(async (tx): Promise<Result> => {
    // Person before order, as shipOrder locks them.
    if (target.shippedById) await lockPerson(tx, target.shippedById);
    const order = await lockedOrder(tx, orderId);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    if (order.status !== "shipped" && order.status !== "delivered") return no("wrong_status", "Only a shipped or delivered order can be undone.");
    const sent = await tx.shopOrder.findUniqueOrThrow({ where: { id: orderId }, select: { shippedById: true, trackingNumber: true, carrier: true } });
    if (sent.shippedById !== target.shippedById) return no("changed", CHANGED_MESSAGE);

    const moved = await tx.shopOrder.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: "placed", trackingNumber: null, carrier: null, supplier: null, shippedById: null, deliveryCode: null },
    });
    if (moved.count !== 1) return no("changed", CHANGED_MESSAGE);

    if (sent.shippedById) {
      const holder = await tx.person.findUnique({ where: { id: sent.shippedById }, select: { bannedAt: true } });
      if (holder && !holder.bannedAt && (await holdsDeskRole(tx, sent.shippedById))) {
        await tx.fulfiller.upsert({ where: { personId: sent.shippedById }, create: { personId: sent.shippedById, addedById: actorId }, update: {} });
        await tx.fulfillmentCommitment.create({ data: { orderId, fulfillerId: sent.shippedById } });
      }
    }

    await tx.orderStatusEvent.create({ data: { orderId, status: UNFULFILLED_STATUS, actorId } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.unfulfilled",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: checked.reason,
      before: { status: order.status, trackingNumber: sent.trackingNumber, carrier: sent.carrier, shippedById: sent.shippedById },
      after: { status: "placed" },
    });
    return { ok: true };
  });
  if (result.ok) await orderUpdate(orderId, "corrected");
  return result;
}
