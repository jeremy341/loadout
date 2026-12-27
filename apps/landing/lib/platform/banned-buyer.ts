// Nothing is bought or sent for a banned account unless an owner says so for that order. Pixl's fulfilment does not look at bans at all;
// LOADOUT warns on the order page and refuses every buying and sending step (orders-data.ts, custom-fulfilment-data.ts). The owner's
// allowance is an audit row, so it needs no column, and it counts only for the ban it was given under: a later ban asks again.
import type { Prisma } from "../generated/prisma/client";
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";

export type BannedOrderKind = "shop" | "custom";

export const BANNED_BUYER_MESSAGE =
  "This buyer's account is banned, so nothing can be bought or sent for them. An owner can allow it on the order page, or cancel the order to refund it.";

const ALLOWANCE: Record<BannedOrderKind, { action: string; targetType: string }> = {
  shop: { action: "shop.order.banned_send_allowed", targetType: "ShopOrder" },
  custom: { action: "custom-order.banned_send_allowed", targetType: "CustomOrder" },
};

type Client = Prisma.TransactionClient;

// Since when the account has been banned, or null. A temporary ban that has run out does not count, even before it is cleared.
export async function bannedSince(client: Client, personId: string, now: Date = new Date()): Promise<Date | null> {
  const person = await client.person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  if (!person?.bannedAt) return null;
  const open = await client.ban.findMany({ where: { personId, liftedAt: null }, select: { expiresAt: true } });
  const ranOut = open.length > 0 && open.every((ban) => ban.expiresAt !== null && ban.expiresAt <= now);
  return ranOut ? null : person.bannedAt;
}

export async function bannedBuyerState(client: Client, kind: BannedOrderKind, orderId: string, personId: string): Promise<{ banned: boolean; allowed: boolean }> {
  const since = await bannedSince(client, personId);
  if (!since) return { banned: false, allowed: false };
  const allowance = await client.auditEvent.findFirst({ where: { ...ALLOWANCE[kind], targetId: orderId, createdAt: { gte: since } }, select: { id: true } });
  return { banned: true, allowed: Boolean(allowance) };
}

export async function bannedSendBlocked(client: Client, kind: BannedOrderKind, orderId: string, personId: string): Promise<boolean> {
  const state = await bannedBuyerState(client, kind, orderId, personId);
  return state.banned && !state.allowed;
}

// Owner only (the action's guard checks the role), never on their own order.
export async function allowBannedSend(kind: BannedOrderKind, orderId: string, ownerId: string, reason: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const checked = checkReason(reason);
  if (!checked.ok) return { ok: false, message: checked.message };
  return db().$transaction(async (tx) => {
    const order = kind === "shop"
      ? await tx.shopOrder.findUnique({ where: { id: orderId }, select: { personId: true } })
      : await tx.customOrder.findUnique({ where: { id: orderId }, select: { personId: true } });
    if (!order) return { ok: false as const, message: "That order does not exist." };
    if (order.personId === ownerId) return { ok: false as const, message: "Another owner has to allow this: it is your own order." };
    const state = await bannedBuyerState(tx, kind, orderId, order.personId);
    if (!state.banned) return { ok: false as const, message: "That account is not banned." };
    if (!state.allowed) {
      const { action, targetType } = ALLOWANCE[kind];
      await recordAudit(tx, { actorId: ownerId, action, targetType, targetId: orderId, reason: checked.reason });
    }
    return { ok: true as const };
  });
}
