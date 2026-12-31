// Fulfilling an accepted Custom Order: claim, buy, ship, deliver. Server only (uses the database). The request's status stays
// "accepted"; who holds it and the dates on the row say where it is. Every move locks the row, checks the claim and the own-order
// rule, and writes its history event and audit row in the same transaction.
//   claimCustomOrder(id, actorId, isOwner)                  one holder at a time; never your own request unless you are an owner
//   releaseCustomOrder(id, actorId, isLead)                 the holder or a lead before it is bought; a lead only until it ships
//   buyCustomOrder(id, actorId, {supplier, costCents}, isOwner)   the holder; over the budget only an owner may record it
//   shipCustomOrder(id, actorId, {trackingNumber, carrier})       the holder; pays the per-item fulfilment payout, never for your own
//   deliverCustomOrder(id, actorId)                         a lead or owner; erases the address
//   cancelCustomOrder(id, actorId, reason)                  an owner, before it ships, never their own: refunds the Ore, gives back
//                                                           the Requisition it used and erases the address
import type { Prisma } from "../generated/prisma/client";
import { BANNED_BUYER_MESSAGE, bannedSendBlocked } from "./banned-buyer";
import { checkReason, recordAudit } from "./audit";
import { tellCustomOrderBuilder } from "./custom-orders-data";
import { customOrderNotice } from "./order-notices";
import { db } from "./db";
import { budgetCents, formatUsd } from "./fulfilment-desk";
import { holdsDeskRole } from "./fulfilment-data";
import { fulfilmentCancelled, fulfilmentPaid } from "./notices";
import { customOrderShortId } from "./custom-orders";
import { appendLedger, lockPerson, type Result } from "./orders-data";
import { creditStaffPay, oreOf } from "./staff-pay";
import {
  canFulfilOwnOrder,
  canReceiveFulfilmentPayout,
  CHANGED_MESSAGE,
  checkCostCents,
  checkShipment,
  fulfilmentPayoutTenths,
  ORDER_SUPPLIER_MAX,
  OWN_ORDER_MESSAGE,
} from "./shop-rules";

const no = (code: string, message: string): Result => ({ ok: false, code, message });

export { customOrderShortId };

async function lockedCustomOrder(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "CustomOrder" WHERE "id" = ${id} FOR UPDATE`;
  return tx.customOrder.findUnique({
    where: { id },
    select: {
      id: true,
      personId: true,
      status: true,
      claimedById: true,
      orderedAt: true,
      shippedAt: true,
      deliveredAt: true,
      currentQuote: { select: { baseOre: true } },
      acceptance: { select: { totalOre: true, requisitionTrack: true } },
    },
  });
}

type Locked = NonNullable<Awaited<ReturnType<typeof lockedCustomOrder>>>;

// The Ore that may be spent: the quote's price before the builder's discount, never below what they paid.
export function customBudgetOre(order: { currentQuote: { baseOre: number } | null; acceptance: { totalOre: number } | null }): number {
  return Math.max(order.currentQuote?.baseOre ?? 0, order.acceptance?.totalOre ?? 0);
}

async function move(
  id: string,
  actorId: string,
  run: (tx: Prisma.TransactionClient, order: Locked) => Promise<Result>,
  lockActor = false,
): Promise<Result> {
  return db().$transaction(async (tx): Promise<Result> => {
    if (lockActor) await lockPerson(tx, actorId);
    const order = await lockedCustomOrder(tx, id);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.status !== "accepted") return no("wrong_status", "Only an accepted Custom Order can be fulfilled.");
    return run(tx, order);
  });
}

async function record(
  tx: Prisma.TransactionClient,
  order: Locked,
  actorId: string,
  input: { action: string; reason: string; event?: { toStatus: string; note?: string }; after: Prisma.InputJsonValue },
): Promise<void> {
  if (input.event) {
    await tx.customOrderEvent.create({ data: { orderId: order.id, fromStatus: order.status, toStatus: input.event.toStatus, actorId, actorType: "reviewer", note: input.event.note ?? null } });
  }
  await recordAudit(tx, { actorId, action: input.action, targetType: "CustomOrder", targetId: order.id, reason: input.reason, after: input.after });
}

export async function claimCustomOrder(id: string, actorId: string, isOwner: boolean): Promise<Result> {
  return move(id, actorId, async (tx, order) => {
    if (!isOwner && !(await holdsDeskRole(tx, actorId))) return no("person_unavailable", "You are no longer a fulfiller.");
    if (!canFulfilOwnOrder(actorId, order.personId, isOwner)) return no("own_order", "You cannot fulfil your own order.");
    if (order.claimedById) return no("claimed", "Someone has already claimed this.");
    // A bought order whose holder is gone can still be picked up, so it gets shipped.
    if (order.shippedAt) return no("wrong_status", "This order is already shipped.");
    const person = await tx.person.findUnique({ where: { id: actorId }, select: { bannedAt: true } });
    if (!person || person.bannedAt) return no("person_unavailable", "This account cannot take orders.");
    await tx.customOrder.update({ where: { id }, data: { claimedById: actorId } });
    await record(tx, order, actorId, { action: "custom-order.claimed", reason: "Fulfiller claimed the Custom Order.", after: { claimedBy: actorId } });
    return { ok: true };
  }, true);
}

export async function releaseCustomOrder(id: string, actorId: string, isLead: boolean): Promise<Result> {
  return move(id, actorId, async (tx, order) => {
    if (!order.claimedById) return no("wrong_status", "Nobody holds this.");
    if (order.claimedById !== actorId && !isLead) return no("not_claimer", "Only the fulfiller who claimed it, or a lead, can release it.");
    if (order.shippedAt) return no("wrong_status", "It is already shipped.");
    if (order.orderedAt && !isLead) return no("wrong_status", "It is already bought, so it stays with its fulfiller. A lead can release it.");
    await tx.customOrder.update({ where: { id }, data: { claimedById: null } });
    await record(tx, order, actorId, { action: "custom-order.released", reason: "The claim on the Custom Order was released.", after: { claimedBy: null } });
    return { ok: true };
  });
}

export async function buyCustomOrder(id: string, actorId: string, input: { supplier?: unknown; costCents: number }, isOwner: boolean): Promise<Result> {
  const cost = checkCostCents(input.costCents);
  if (!cost.ok) return no("bad_cost", cost.message);
  const supplier = typeof input.supplier === "string" ? input.supplier.trim() : "";
  if (supplier.length > ORDER_SUPPLIER_MAX) return no("bad_supplier", `Keep the supplier under ${ORDER_SUPPLIER_MAX} characters.`);
  const result = await move(id, actorId, async (tx, order) => {
    if (order.claimedById !== actorId) return no("not_claimer", "Only the fulfiller who claimed it can record the purchase.");
    if (order.orderedAt) return no("wrong_status", "It is already bought.");
    if (await bannedSendBlocked(tx, "custom", id, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
    const budget = budgetCents(customBudgetOre(order));
    if (cost.value > budget && !isOwner) return no("over_budget", `That is over the ${formatUsd(budget)} budget. Don't buy it: ask an owner to take it on.`);
    await tx.customOrder.update({ where: { id }, data: { orderedAt: new Date() } });
    await record(tx, order, actorId, {
      action: "custom-order.ordered",
      reason: "Fulfiller bought the item.",
      event: { toStatus: "ordered" },
      after: { costCents: cost.value, budgetCents: budget, ...(supplier ? { supplier } : {}) },
    });
    return { ok: true };
  });
  if (result.ok) await notifyOwner(id, "bought");
  return result;
}

export async function shipCustomOrder(id: string, actorId: string, input: { trackingNumber: unknown; carrier?: unknown }): Promise<Result> {
  const shipment = checkShipment(input);
  if (!shipment.ok) return no("bad_shipment", shipment.message);
  let paid = null as { number: string; ore: number } | null;
  const result = await move(
    id,
    actorId,
    async (tx, order) => {
      if (order.claimedById !== actorId) return no("not_claimer", "Only the fulfiller who claimed it can ship it.");
      if (!order.orderedAt) return no("wrong_status", "Record the purchase before shipping.");
      if (order.shippedAt) return no("changed", CHANGED_MESSAGE);
      if (await bannedSendBlocked(tx, "custom", id, order.personId)) return no("banned_buyer", BANNED_BUYER_MESSAGE);
      await tx.customOrder.update({ where: { id }, data: { shippedAt: new Date(), trackingNumber: shipment.value.trackingNumber, carrier: shipment.value.carrier } });
      const tenths = canReceiveFulfilmentPayout(actorId, order.personId) ? fulfilmentPayoutTenths({ items: 1, grant: false }) : 0;
      const payoutOre = oreOf(tenths);
      const number = `CO-${customOrderShortId(id)}`;
      if (payoutOre > 0) {
        await creditStaffPay(tx, { personId: actorId, tenths, source: "fulfilment", reason: `Shipped ${number}` }, new Date());
        paid = { number, ore: payoutOre };
      }
      await record(tx, order, actorId, {
        action: "custom-order.shipped",
        reason: `Fulfiller shipped ${number}.`,
        event: { toStatus: "shipped" },
        after: { trackingNumber: shipment.value.trackingNumber, carrier: shipment.value.carrier, payoutOre },
      });
      return { ok: true };
    },
    true,
  );
  if (result.ok) {
    await notifyOwner(id, "shipped");
    if (paid) await fulfilmentPaid(actorId, paid.number, paid.ore);
  }
  return result;
}

export async function deliverCustomOrder(id: string, actorId: string, isOwner: boolean): Promise<Result> {
  const result = await move(id, actorId, async (tx, order) => {
    if (order.personId === actorId && !isOwner) return no("own_order", OWN_ORDER_MESSAGE);
    if (!order.shippedAt || order.deliveredAt) return no("wrong_status", "Only a shipped order can be marked delivered.");
    await tx.customOrder.update({ where: { id }, data: { deliveredAt: new Date(), shipTo: null } });
    await record(tx, order, actorId, { action: "custom-order.delivered", reason: "Marked delivered. The address was deleted.", event: { toStatus: "delivered" }, after: { delivered: true } });
    return { ok: true };
  });
  if (result.ok) await notifyOwner(id, "delivered");
  return result;
}

export async function cancelCustomOrder(id: string, actorId: string, reason: unknown): Promise<Result> {
  const checked = checkReason(reason);
  if (!checked.ok) return no("reason_required", checked.message);
  const target = await db().customOrder.findUnique({ where: { id }, select: { personId: true } });
  if (!target) return no("not_found", "That order does not exist.");
  // Who to tell: the fulfiller holding it and, once it is bought, whoever bought it (they may have been released since).
  let fulfillers: string[] = [];
  let bought = false;
  const result = await db().$transaction(async (tx): Promise<Result> => {
    // The buyer first, as at acceptance: the refund and the Requisition cannot interleave with another spend.
    await lockPerson(tx, target.personId);
    const order = await lockedCustomOrder(tx, id);
    if (!order) return no("not_found", "That order does not exist.");
    if (order.personId === actorId) return no("own_order", OWN_ORDER_MESSAGE);
    if (order.status !== "accepted" || !order.acceptance) return no("wrong_status", "Only an accepted Custom Order can be cancelled.");
    if (order.shippedAt) return no("wrong_status", "It is already shipped, so it cannot be cancelled.");
    const { totalOre, requisitionTrack } = order.acceptance;
    bought = order.orderedAt !== null;
    const purchase = bought ? await tx.customOrderEvent.findFirst({ where: { orderId: id, toStatus: "ordered" }, orderBy: { createdAt: "desc" }, select: { actorId: true } }) : null;
    fulfillers = [order.claimedById, purchase?.actorId].filter((person): person is string => Boolean(person) && person !== actorId);
    await tx.customOrder.update({ where: { id }, data: { status: "cancelled", claimedById: null, shipTo: null } });
    if (totalOre > 0) await appendLedger(tx, order.personId, { amountOre: totalOre, kind: "shop_refund", reason: `Refund for cancelled Custom Order ${customOrderShortId(id)}` });
    if (requisitionTrack) {
      // Uses without a shop order are all alike within a track, so giving back any one of them returns this one.
      const use = await tx.requisitionUse.findFirst({ where: { personId: order.personId, orderId: null, track: requisitionTrack }, orderBy: { usedAt: "desc" }, select: { id: true } });
      if (use) await tx.requisitionUse.delete({ where: { id: use.id } });
    }
    await record(tx, order, actorId, {
      action: "custom-order.cancelled",
      reason: checked.reason,
      event: { toStatus: "cancelled", note: checked.reason },
      after: { status: "cancelled", refundOre: totalOre, requisitionReturned: requisitionTrack ?? "none" },
    });
    return { ok: true };
  });
  if (result.ok) {
    await notifyOwner(id, "cancelled", checked.reason);
    await fulfilmentCancelled(fulfillers, `CO-${customOrderShortId(id)}`, bought);
  }
  return result;
}

async function notifyOwner(id: string, step: "bought" | "shipped" | "delivered" | "cancelled", reason = ""): Promise<void> {
  const order = await db().customOrder.findUnique({ where: { id }, select: { personId: true } });
  if (!order) return;
  const { title, body } = customOrderNotice(step === "cancelled" ? { step, reason } : { step });
  await tellCustomOrderBuilder(order.personId, id, title, body);
}
