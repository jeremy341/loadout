// Fulfillers and order commitments in the database. Server only (uses the database).
//   addFulfiller(actorId, personId, reason)      -> Result; grants the fulfiller role and makes their Fulfiller row; audited
//   removeFulfiller(actorId, personId, reason)   -> Result; takes the role away, alerts off, history kept; refused while a claim is open
//   commitOrder(orderId, fulfillerId)            -> CommitResult; one open commitment per order; audited in the same transaction
//   reassignCommitment(orderId, actorId)         -> Result; owner takes the claim: closes the open one, opens one for the actor
//   unclaimOrder(orderId, actorId, isLead)      -> Result; the holder or a lead releases the claim before the order is bought
//   completeCommitment(commitmentId, fulfillerId) -> Result; marks the fulfiller's own commitment done
//   listCommitments(opts?)                        -> CommitmentRow[], newest first
//
// Caller checks: addFulfiller and removeFulfiller must be called from an owner action (requireAccess("owner") in actions.ts style);
// the actor id is recorded in the audit row, not checked here. commitOrder takes the fulfiller id and owner role from the session;
// completeCommitment takes the fulfiller id. Only an owner may commit their own order (canCommit in shop-rules.ts).
//
// Schema note: Fulfiller -> FulfillmentCommitment cascades on delete, so the Fulfiller row is never deleted here; removal only takes
// the role away.
import type { Prisma } from "../generated/prisma/client";
import { FULFILLER, FULFILMENT_LEAD } from "../reviewer/access";
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";
import { teamAccessChanged } from "./notices";
import { lockPerson } from "./orders-data";
import { canCommit, canRemoveFulfiller } from "./shop-rules";
import { SPONSOR_ROLE } from "./sponsor-login";

// A claim and a removal both lock the person's row first, so whichever comes second sees what the first one wrote. A claim then
// reads the grant again: the session's answer was read before the lock and may be of someone already taken off the roster.
export async function holdsDeskRole(tx: Prisma.TransactionClient, personId: string): Promise<boolean> {
  return (await tx.roleGrant.count({ where: { personId, role: { in: [FULFILLER, FULFILMENT_LEAD] } } })) > 0;
}

export type Result = { ok: true } | { ok: false; message: string };
export type CommitResult = { ok: true; commitmentId: string } | { ok: false; message: string };

export type CommitmentRow = {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  fulfillerId: string;
  committedAt: Date;
  doneAt: Date | null;
};

// The roster is data: a fulfiller is a person holding the "fulfiller" role grant (what lets them open the desk), and their Fulfiller row
// keeps their claims and alert opt-in. Adding writes both in one audited transaction. Re-adding someone keeps their old row.
export async function addFulfiller(actorId: string, personId: string, reason: unknown): Promise<Result> {
  const checked = checkReason(reason);
  if (!checked.ok) return { ok: false, message: checked.message };

  const result = await db().$transaction(async (tx): Promise<Result> => {
    const person = await tx.person.findUnique({
      where: { id: personId },
      select: { bannedAt: true, roles: { where: { role: SPONSOR_ROLE }, select: { id: true } } },
    });
    if (!person || person.bannedAt || person.roles.length > 0) return { ok: false, message: "That person cannot be a fulfiller." };
    const granted = await tx.roleGrant.findUnique({ where: { personId_role: { personId, role: FULFILLER } }, select: { id: true } });
    if (granted) return { ok: false, message: "That person is already a fulfiller." };

    await tx.roleGrant.create({ data: { personId, role: FULFILLER } });
    await tx.fulfiller.upsert({ where: { personId }, create: { personId, addedById: actorId }, update: {} });
    await recordAudit(tx, {
      actorId,
      action: "fulfiller.added",
      targetType: "Person",
      targetId: personId,
      reason: checked.reason,
      after: { fulfiller: true },
    });
    return { ok: true };
  });
  if (result.ok) await teamAccessChanged(personId, { added: ["fulfiller"], removed: [], reason: checked.reason }, `fulfiller-added:${personId}:${Date.now()}`);
  return result;
}

// Removing takes the role away and turns their order alerts off. Their Fulfiller row and claim history stay. Refused while they still
// hold an open claim, so no order is left with a holder who can no longer open it.
export async function removeFulfiller(actorId: string, personId: string, reason: unknown): Promise<Result> {
  const checked = checkReason(reason);
  if (!checked.ok) return { ok: false, message: checked.message };

  const result = await db().$transaction(async (tx): Promise<Result> => {
    await lockPerson(tx, personId);
    const granted = await tx.roleGrant.findUnique({ where: { personId_role: { personId, role: FULFILLER } }, select: { id: true } });
    if (!granted) return { ok: false, message: "That person is not a fulfiller." };
    const open = await tx.fulfillmentCommitment.count({ where: { fulfillerId: personId, doneAt: null } });
    // An unshipped Custom Order is a claim too.
    const custom = await tx.customOrder.count({ where: { claimedById: personId, status: "accepted", shippedAt: null } });
    const verdict = canRemoveFulfiller(open + custom);
    if (!verdict.ok) return verdict;

    await tx.roleGrant.delete({ where: { id: granted.id } });
    await tx.fulfiller.updateMany({ where: { personId }, data: { alertsOn: false } });
    await recordAudit(tx, {
      actorId,
      action: "fulfiller.removed",
      targetType: "Person",
      targetId: personId,
      reason: checked.reason,
      before: { fulfiller: true },
      after: { fulfiller: false },
    });
    return { ok: true };
  });
  if (result.ok) await teamAccessChanged(personId, { added: [], removed: ["fulfiller"], reason: checked.reason }, `fulfiller-removed:${personId}:${Date.now()}`);
  return result;
}

// isFulfiller comes from the session (the "fulfiller" role grant, or an owner): the role is the roster. The Fulfiller row that holds
// claims and the alert opt-in is created on the first claim, so a role granted from Team & roles works straight away.
export async function commitOrder(orderId: string, fulfillerId: string, isOwner: boolean, isFulfiller = true): Promise<CommitResult> {
  return db().$transaction(async (tx): Promise<CommitResult> => {
    await lockPerson(tx, fulfillerId);
    // Locks the order row so two fulfillers cannot both see "no open commitment" and both insert one.
    await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.shopOrder.findUnique({ where: { id: orderId }, select: { personId: true, status: true } });
    if (!order) return { ok: false, message: "That order does not exist." };

    const onRoster = isFulfiller && (await holdsDeskRole(tx, fulfillerId));
    const verdict = await commitCheck(tx, orderId, fulfillerId, order, isOwner, onRoster);
    if (!verdict.ok) return verdict;

    await ensureFulfillerRow(tx, fulfillerId);
    const commitment = await tx.fulfillmentCommitment.create({ data: { orderId, fulfillerId }, select: { id: true } });
    await recordAudit(tx, {
      actorId: fulfillerId,
      action: "shop.order.claimed",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: "Fulfiller claimed the order.",
      before: { claimed: false },
      after: { claimed: true, commitmentId: commitment.id },
    });
    return { ok: true, commitmentId: commitment.id };
  });
}

// An owner or a fulfilment lead takes an order over: the open claim is closed and a new one is opened for the actor, in one
// transaction. The usual fulfiller checks apply to the new holder (canCommit), including the owner exception for their own order.
// Placed and packed orders only.
export async function reassignCommitment(orderId: string, actorId: string, isOwner: boolean, isFulfiller = true): Promise<Result> {
  return db().$transaction(async (tx): Promise<Result> => {
    const person = await lockPerson(tx, actorId);
    await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.shopOrder.findUnique({ where: { id: orderId }, select: { number: true, personId: true, status: true } });
    if (!order) return { ok: false, message: "That order does not exist." };
    if (order.status !== "placed" && order.status !== "packed") return { ok: false, message: "Only a new or packed order can change its claim." };

    const onRoster = isFulfiller && (await holdsDeskRole(tx, actorId));
    // The open claim is closed first, so the check below sees no open commitment and the new one is the only one.
    const verdict = canCommit({
      fulfillerId: actorId,
      isFulfiller: onRoster || isOwner,
      isOwner,
      fulfillerBanned: !person || Boolean(person.bannedAt),
      orderPersonId: order.personId,
      orderStatus: order.status,
      openCommitments: 0,
    });
    if (!verdict.ok) return verdict;

    await ensureFulfillerRow(tx, actorId);
    const now = new Date();
    const previous = await tx.fulfillmentCommitment.findMany({ where: { orderId, doneAt: null }, select: { fulfillerId: true } });
    await tx.fulfillmentCommitment.updateMany({ where: { orderId, doneAt: null }, data: { doneAt: now } });
    const commitment = await tx.fulfillmentCommitment.create({ data: { orderId, fulfillerId: actorId }, select: { id: true } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.reassigned",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `${isOwner ? "Owner" : "Fulfilment lead"} took over the claim on order ${order.number}.`,
      before: { claimedBy: previous.map((row) => row.fulfillerId) },
      after: { claimedBy: actorId, commitmentId: commitment.id },
    });
    return { ok: true };
  });
}

// Releases a claim so someone else can take the order. Only before it is bought: after that the money is spent by the holder, and a
// lead takes it over instead.
export async function unclaimOrder(orderId: string, actorId: string, isLead: boolean): Promise<Result> {
  return db().$transaction(async (tx): Promise<Result> => {
    await tx.$queryRaw`SELECT "id" FROM "ShopOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.shopOrder.findUnique({ where: { id: orderId }, select: { number: true, status: true } });
    if (!order) return { ok: false, message: "That order does not exist." };
    const claim = await tx.fulfillmentCommitment.findFirst({ where: { orderId, doneAt: null }, select: { id: true, fulfillerId: true } });
    if (!claim) return { ok: false, message: "Nobody holds this order." };
    if (claim.fulfillerId !== actorId && !isLead) return { ok: false, message: "Only the fulfiller who claimed it, or a lead, can release it." };
    if (order.status !== "placed") return { ok: false, message: "It is already bought, so it stays with its fulfiller. A lead can take it over." };
    await tx.fulfillmentCommitment.update({ where: { id: claim.id }, data: { doneAt: new Date() } });
    await recordAudit(tx, {
      actorId,
      action: "shop.order.unclaimed",
      targetType: "ShopOrder",
      targetId: orderId,
      reason: `Claim on order ${order.number} released.`,
      before: { claimedBy: claim.fulfillerId },
      after: { claimedBy: null },
    });
    return { ok: true };
  });
}

async function commitCheck(
  tx: Prisma.TransactionClient,
  orderId: string,
  fulfillerId: string,
  order: { personId: string; status: string },
  isOwner: boolean,
  isFulfiller: boolean,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const person = await tx.person.findUnique({ where: { id: fulfillerId }, select: { bannedAt: true } });
  const openCommitments = await tx.fulfillmentCommitment.count({ where: { orderId, doneAt: null } });
  return canCommit({
    fulfillerId,
    isFulfiller: isFulfiller || isOwner,
    isOwner,
    fulfillerBanned: !person || Boolean(person.bannedAt),
    orderPersonId: order.personId,
    orderStatus: order.status,
    openCommitments,
  });
}

// The Fulfiller row is the FK target for claims. Created once, by the person themself (addedById), never changed here.
async function ensureFulfillerRow(tx: Prisma.TransactionClient, personId: string): Promise<void> {
  await tx.fulfiller.upsert({ where: { personId }, create: { personId, addedById: personId }, update: {} });
}

export async function completeCommitment(commitmentId: string, fulfillerId: string): Promise<Result> {
  const moved = await db().fulfillmentCommitment.updateMany({
    where: { id: commitmentId, fulfillerId, doneAt: null },
    data: { doneAt: new Date() },
  });
  if (moved.count !== 1) return { ok: false, message: "That commitment is not open for you." };
  return { ok: true };
}

export async function listCommitments(opts: { fulfillerId?: string; open?: boolean } = {}): Promise<CommitmentRow[]> {
  const rows = await db().fulfillmentCommitment.findMany({
    where: {
      ...(opts.fulfillerId ? { fulfillerId: opts.fulfillerId } : {}),
      ...(opts.open === undefined ? {} : opts.open ? { doneAt: null } : { doneAt: { not: null } }),
    },
    include: { order: { select: { number: true, status: true } } },
    orderBy: [{ committedAt: "desc" }, { id: "desc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.number,
    orderStatus: row.order.status,
    fulfillerId: row.fulfillerId,
    committedAt: row.committedAt,
    doneAt: row.doneAt,
  }));
}
