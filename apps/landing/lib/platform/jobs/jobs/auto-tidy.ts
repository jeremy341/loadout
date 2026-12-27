// auto-tidy: three housekeeping moves staff would otherwise make by hand. Each one can be undone, and none of them moves
// money, gives a verdict or bans anyone. The day counts are provisional.
//
//   - An order claim with nothing bought after CLAIM_IDLE_DAYS goes back to the queue. Undo: claim it again. A flagged
//     order is left alone, since its fulfiller is waiting on an owner, and the days start again once the flag is cleared.
//   - A Custom Order quote the builder has not answered in QUOTE_LAPSE_DAYS goes back to them as "changes requested".
//     Undo: they send the request again. Skipped while Custom Orders are switched off, when they could not.
//   - A community goal closes once its end date has passed. Undo: reopen it. It is closed this way once only, so a
//     reopened goal stays open.
import { recordAudit } from "../../audit";
import { customOrdersEnabled, transitionCustomOrder, type CustomOrderStatus } from "../../custom-orders";
import { tellCustomOrderBuilder } from "../../custom-orders-data";
import { db } from "../../db";
import { tell } from "../../notices";
import { FLAG_CLEARED_STATUS, isFlaggedFromEvents } from "../../shop-rules";
import type { JobSummary } from "../registry";

export const CLAIM_IDLE_DAYS = 5;
export const QUOTE_LAPSE_DAYS = 14;
const ACTOR = "job:auto-tidy";
const DAY = 86_400_000;
const LAPSED = `The quote was not answered in ${QUOTE_LAPSE_DAYS} days, so it has lapsed. Send the request again for a new one.`;

async function releaseShopClaims(cutoff: Date, now: Date): Promise<number> {
  const stale = await db().fulfillmentCommitment.findMany({
    where: { doneAt: null, committedAt: { lte: cutoff }, order: { status: "placed" } },
    select: { id: true, orderId: true, fulfillerId: true },
  });
  let released = 0;
  for (const claim of stale) {
    const number = await db().$transaction(async (tx) => {
      // The same lock a claim, a purchase and a release take, so this cannot undo work that is just being done.
      await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${claim.orderId} FOR UPDATE`;
      const order = await tx.shopOrder.findUnique({ where: { id: claim.orderId }, select: { number: true, status: true, events: { select: { status: true, at: true } } } });
      if (!order || order.status !== "placed" || isFlaggedFromEvents(order.events)) return null;
      if (order.events.some((event) => event.status === FLAG_CLEARED_STATUS && event.at > cutoff)) return null;
      const closed = await tx.fulfillmentCommitment.updateMany({ where: { id: claim.id, doneAt: null }, data: { doneAt: now } });
      if (closed.count !== 1) return null;
      await recordAudit(tx, {
        actorId: ACTOR, action: "shop.order.unclaimed", targetType: "ShopOrder", targetId: claim.orderId,
        reason: `Nothing was bought in ${CLAIM_IDLE_DAYS} days, so the claim on order ${order.number} was released.`,
        before: { claimedBy: claim.fulfillerId }, after: { claimedBy: null },
      });
      return order.number;
    });
    if (!number) continue;
    released += 1;
    await tell(claim.fulfillerId, "order-update", { title: `Your claim on ${number} was released`, body: `Nothing was bought in ${CLAIM_IDLE_DAYS} days. Claim it again if you are still on it.` }, `claim-lapsed:${claim.id}`);
  }
  return released;
}

// A Custom Order has no claim time of its own. "Untouched since the cutoff" is the rule: any change to it restarts the clock.
async function releaseCustomClaims(cutoff: Date): Promise<number> {
  const where = { status: "accepted", claimedById: { not: null }, orderedAt: null, shippedAt: null, updatedAt: { lte: cutoff } };
  const stale = await db().customOrder.findMany({ where, select: { id: true, claimedById: true } });
  let released = 0;
  for (const order of stale) {
    const fulfiller = order.claimedById!;
    const done = await db().$transaction(async (tx) => {
      const moved = await tx.customOrder.updateMany({ where: { ...where, id: order.id, claimedById: fulfiller }, data: { claimedById: null } });
      if (moved.count !== 1) return false;
      await recordAudit(tx, {
        actorId: ACTOR, action: "custom-order.released", targetType: "CustomOrder", targetId: order.id,
        reason: `Nothing was bought in ${CLAIM_IDLE_DAYS} days, so the claim was released.`,
        before: { claimedBy: fulfiller }, after: { claimedBy: null },
      });
      return true;
    });
    if (!done) continue;
    released += 1;
    await tell(fulfiller, "order-update", { title: "Your claim on a Custom Order was released", body: `Nothing was bought in ${CLAIM_IDLE_DAYS} days. Claim it again if you are still on it.`, href: null }, `claim-lapsed:${order.id}:${cutoff.toISOString().slice(0, 10)}`);
  }
  return released;
}

async function lapseQuotes(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - QUOTE_LAPSE_DAYS * DAY);
  const transition = transitionCustomOrder("quoted" satisfies CustomOrderStatus, "lapse_quote");
  if (!transition.ok) return 0;
  const stale = await db().customOrder.findMany({
    where: { status: "quoted", currentQuote: { createdAt: { lte: cutoff } } },
    select: { id: true, personId: true, currentQuoteId: true },
  });
  let lapsed = 0;
  for (const order of stale) {
    const done = await db().$transaction(async (tx) => {
      // A newer quote, or an answer that arrived just now, changes one of these two, and then nothing happens.
      const moved = await tx.customOrder.updateMany({ where: { id: order.id, status: "quoted", currentQuoteId: order.currentQuoteId }, data: { status: transition.status } });
      if (moved.count !== 1) return false;
      await tx.customOrderEvent.create({ data: { orderId: order.id, fromStatus: "quoted", toStatus: transition.status, actorId: ACTOR, actorType: "system", note: LAPSED } });
      await recordAudit(tx, { actorId: ACTOR, action: "custom_order.quote_lapsed", targetType: "CustomOrder", targetId: order.id, reason: LAPSED, before: { status: "quoted" }, after: { status: transition.status } });
      return true;
    });
    if (!done) continue;
    lapsed += 1;
    await tellCustomOrderBuilder(order.personId, order.id, "Your Custom Order quote lapsed", LAPSED);
  }
  return lapsed;
}

// The end date is a day, stored as its first moment, so the goal stays open through that whole day.
async function closeGoals(now: Date): Promise<number> {
  const ended = await db().communityGoal.findMany({ where: { closedAt: null, endsAt: { lte: new Date(now.getTime() - DAY) } }, select: { id: true, endsAt: true } });
  let closed = 0;
  for (const goal of ended) {
    const done = await db().$transaction(async (tx) => {
      const before = await tx.auditEvent.count({ where: { action: "community-goal.auto_closed", targetId: goal.id } });
      if (before > 0) return false;
      const moved = await tx.communityGoal.updateMany({ where: { id: goal.id, closedAt: null, endsAt: goal.endsAt }, data: { closedAt: goal.endsAt } });
      if (moved.count !== 1) return false;
      await recordAudit(tx, { actorId: ACTOR, action: "community-goal.auto_closed", targetType: "CommunityGoal", targetId: goal.id, reason: "Its end date passed." });
      return true;
    });
    if (done) closed += 1;
  }
  return closed;
}

export async function runAutoTidy(now: Date, env: Record<string, string | undefined> = process.env): Promise<JobSummary> {
  const cutoff = new Date(now.getTime() - CLAIM_IDLE_DAYS * DAY);
  return {
    shopClaimsReleased: await releaseShopClaims(cutoff, now),
    customClaimsReleased: await releaseCustomClaims(cutoff),
    quotesLapsed: customOrdersEnabled(env) ? await lapseQuotes(now) : 0,
    goalsClosed: await closeGoals(now),
  };
}
