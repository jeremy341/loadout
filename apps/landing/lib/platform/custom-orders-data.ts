import type { Prisma } from "../generated/prisma/client";
import { recordAudit } from "./audit";
import { alertRecipients, orderAlertDedupe, orderAlertText, orderAlertsOn, ORDER_ALERT_KIND } from "./bot/order-alerts";
import { enqueue } from "./bot/outbox-data";
import { db } from "./db";
import { balances } from "./ledger";
import { notify } from "./notifications-data";
import { acceptCustomOrderQuote, canSubmitCustomOrder, calculateCustomQuote, checkCustomOrderQuote, checkCustomOrderRequest, customOrdersEnabled, requestEligibility, transitionCustomOrder, type AcceptCustomOrderTx, type CustomOrderQuoteSnapshot, type CustomOrderStatus, type Eligibility } from "./custom-orders";
import { requisitionsAvailable, requisitionsEarned, type RequisitionCounts } from "./requisitions";
import { TRACKS, type Track } from "./progress";
import type { TrackHours } from "./shop";

export type CustomOrderActionResult =
  | { ok: true; id: string; personId?: string; quoteVersion?: number; totalOre?: number; alreadyAccepted?: boolean }
  | { ok: false; code: string; message: string; field?: string };

const fail = (code: string, message: string, field?: string): CustomOrderActionResult => ({ ok: false, code, message, ...(field ? { field } : {}) });
const emptyHours = (): TrackHours => ({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });

type ProjectReader = Pick<Prisma.TransactionClient, "$queryRaw">;
type RequisitionReader = Pick<Prisma.TransactionClient, "$queryRaw" | "requisitionUse">;

// Approved track hours go to whoever did the work (owner decision, 10 Dec 2026): a journal author is credited the minutes their
// approved entries kept, and the builder the project's approved minutes less their teammates' share. A solo ship counts exactly
// as before. The count stays the builder's own approved projects; team projects do not add to a teammate's count.
async function approvedProgress(client: ProjectReader, personId: string): Promise<{ count: number; hours: TrackHours }> {
  const [row] = await client.$queryRaw<{
    count: bigint | number;
    toolsMinutes: bigint | number | null;
    systemsMinutes: bigint | number | null;
    computeMinutes: bigint | number | null;
    hardwareMinutes: bigint | number | null;
  }[]>`
    WITH "credited" AS (
      SELECT p."track", p."ownerId" = ${personId} AS "owned",
        CASE WHEN p."ownerId" = ${personId}
          THEN GREATEST(p."approvedMinutes" - COALESCE((
            SELECT SUM(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5))) FROM "JournalEntry" j
            WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" <> ${personId}), 0), 0)
          ELSE COALESCE((
            SELECT SUM(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5))) FROM "JournalEntry" j
            WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}), 0)
        END AS "minutes"
      FROM "Project" p
      WHERE p."status" = 'approved' AND (p."ownerId" = ${personId} OR EXISTS (
        SELECT 1 FROM "JournalEntry" j WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}))
    )
    SELECT
      COUNT(*) FILTER (WHERE "owned") AS "count",
      COALESCE(SUM("minutes") FILTER (WHERE "track" = 'Tools'), 0)::bigint AS "toolsMinutes",
      COALESCE(SUM("minutes") FILTER (WHERE "track" = 'Systems'), 0)::bigint AS "systemsMinutes",
      COALESCE(SUM("minutes") FILTER (WHERE "track" = 'Compute'), 0)::bigint AS "computeMinutes",
      COALESCE(SUM("minutes") FILTER (WHERE "track" = 'Hardware'), 0)::bigint AS "hardwareMinutes"
    FROM "credited"
  `;
  const hours = emptyHours();
  if (!row) return { count: 0, hours };
  hours.Tools = Number(row.toolsMinutes ?? 0) / 60;
  hours.Systems = Number(row.systemsMinutes ?? 0) / 60;
  hours.Compute = Number(row.computeMinutes ?? 0) / 60;
  hours.Hardware = Number(row.hardwareMinutes ?? 0) / 60;
  return { count: Number(row.count), hours };
}

async function availableRequisitionsFor(client: RequisitionReader, personId: string): Promise<RequisitionCounts> {
  const progress = await approvedProgress(client, personId);
  // An accepted Custom Order writes a RequisitionUse row (no ShopOrder), so shop checkout and Custom Orders share one count.
  const uses = await client.requisitionUse.groupBy({
    by: ["track"],
    where: { personId, OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] },
    _count: { _all: true },
  });
  const used = emptyHours();
  for (const row of uses) {
    const track = TRACKS.find((candidate) => candidate === row.track);
    if (track) used[track] = row._count._all;
  }
  return requisitionsAvailable(requisitionsEarned(progress.hours), used);
}

export async function customOrderRequisitionsForPerson(personId: string): Promise<RequisitionCounts> {
  return availableRequisitionsFor(db(), personId);
}

export async function customOrderEligibilityForPerson(personId: string): Promise<Eligibility & { approvedProjectCount: number }> {
  const progress = await approvedProgress(db(), personId);
  return { ...requestEligibility({ approvedProjectCount: progress.count, trackHours: progress.hours }), approvedProjectCount: progress.count };
}

async function lockPerson(tx: Prisma.TransactionClient, personId: string): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
  const person = await tx.person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  return Boolean(person) && person?.bannedAt === null;
}

async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "CustomOrder" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.customOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      personId: true,
      itemName: true,
      status: true,
      currentQuoteId: true,
      currentQuote: { select: { id: true, version: true } },
      quotes: { select: { version: true } },
      acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true } },
    },
  });
}

async function notifyBuilder(personId: string, orderId: string, title: string, body: string): Promise<void> {
  try {
    await notify(personId, "order-update", { title, body, href: `/dashboard/custom-orders/${orderId}` });
  } catch {
    console.warn("custom_order.participant_notification_failed");
  }
}

async function queueCustomOrderAlert(orderId: string, env: Record<string, string | undefined>): Promise<void> {
  if (!orderAlertsOn(env)) return;
  try {
    const order = await db().customOrder.findUnique({ where: { id: orderId }, select: { personId: true, itemName: true, createdAt: true } });
    if (!order) return;
    const rows = await db().fulfiller.findMany({
      where: { alertsOn: true, personId: { not: order.personId } },
      select: { personId: true, person: { select: { slackId: true, bannedAt: true } } },
    });
    const recipients = alertRecipients(rows.map((row) => ({ personId: row.personId, slackId: row.person.slackId, bannedAt: row.person.bannedAt })), order.personId);
    const text = orderAlertText({
      number: `CO-${orderId.slice(0, 12)}`,
      lines: [{ name: `Custom Order: ${order.itemName ?? "request details removed"}`, quantity: 1 }],
      at: order.createdAt,
    });
    for (const recipient of recipients) {
      await enqueue({ kind: ORDER_ALERT_KIND, slackId: recipient.slackId, text, href: null, dedupeKey: orderAlertDedupe(orderId, recipient.personId) });
    }
  } catch {
    console.warn("custom_order.alert_not_queued");
  }
}

export async function submitCustomOrder(
  personId: string,
  raw: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders open after the first run.");
  const checked = checkCustomOrderRequest(raw);
  if (!checked.ok) return fail("invalid_request", checked.message, checked.field);
  const created = await db().$transaction(async (tx): Promise<CustomOrderActionResult> => {
    if (!(await lockPerson(tx, personId))) return fail("account_unavailable", "This account cannot submit a Custom Order right now.");
    const progress = await approvedProgress(tx, personId);
    const eligible = requestEligibility({ approvedProjectCount: progress.count, trackHours: progress.hours });
    const permission = canSubmitCustomOrder({ enabled: true, eligibility: eligible });
    if (!permission.ok) return fail(permission.code, permission.message);
    const transition = transitionCustomOrder(null, "submit");
    if (!transition.ok) return fail(transition.code, transition.message);
    const order = await tx.customOrder.create({
      data: {
        personId,
        ...checked.value,
        status: transition.status,
        events: { create: { fromStatus: null, toStatus: transition.status, actorId: personId, actorType: "participant", note: "Request submitted." } },
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorId: personId,
      action: "custom_order.submitted",
      targetType: "CustomOrder",
      targetId: order.id,
      reason: "Builder submitted a Custom Order request.",
      after: { itemName: checked.value.itemName, country: checked.value.country },
    });
    return { ok: true, id: order.id, personId };
  });
  if (created.ok) {
    await notifyBuilder(personId, created.id, "Custom Order request received", "Your request is waiting for staff review.");
    await queueCustomOrderAlert(created.id, env);
  }
  return created;
}

type StaffTransitionAction = "request_changes" | "staff_decline";

async function staffTransition(
  input: { orderId: string; actorId: string; action: StaffTransitionAction; rawReason: unknown },
  env: Record<string, string | undefined>,
): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders are paused while the feature flag is off.");
  const reason = typeof input.rawReason === "string" ? input.rawReason.trim() : "";
  if (reason.length < 10) return fail("invalid_reason", "Write a reason in at least 10 characters.", "reason");
  if (reason.length > 500) return fail("invalid_reason", "Keep the reason under 500 characters.", "reason");
  const result = await db().$transaction(async (tx): Promise<CustomOrderActionResult> => {
    const order = await lockOrder(tx, input.orderId);
    if (!order) return fail("not_found", "That Custom Order does not exist.");
    const transition = transitionCustomOrder(order.status as CustomOrderStatus, input.action);
    if (!transition.ok) return fail(transition.code, transition.message);
    const moved = await tx.customOrder.updateMany({ where: { id: order.id, status: order.status }, data: { status: transition.status } });
    if (moved.count !== 1) return fail("changed", "This Custom Order changed. Reload it before deciding.");
    await tx.customOrderEvent.create({ data: { orderId: input.orderId, fromStatus: order.status, toStatus: transition.status, actorId: input.actorId, actorType: "reviewer", note: reason } });
    await recordAudit(tx, {
      actorId: input.actorId,
      action: input.action === "request_changes" ? "custom_order.changes_requested" : "custom_order.declined",
      targetType: "CustomOrder",
      targetId: input.orderId,
      reason,
      before: { status: order.status },
      after: { status: transition.status },
    });
    return { ok: true, id: input.orderId, personId: order.personId };
  });
  if (result.ok && result.personId) {
    const title = input.action === "request_changes" ? "Custom Order changes requested" : "Custom Order declined";
    const body = input.action === "request_changes" ? "Staff left a note on your request." : reason;
    await notifyBuilder(result.personId, input.orderId, title, body);
  }
  return result;
}

export async function requestCustomOrderChanges(orderId: string, actorId: string, reason: unknown, env = process.env): Promise<CustomOrderActionResult> {
  return staffTransition({ orderId, actorId, action: "request_changes", rawReason: reason }, env);
}

export async function declineCustomOrder(orderId: string, actorId: string, reason: unknown, env = process.env): Promise<CustomOrderActionResult> {
  return staffTransition({ orderId, actorId, action: "staff_decline", rawReason: reason }, env);
}

export async function issueCustomOrderQuote(
  orderId: string,
  actorId: string,
  raw: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders are paused while the feature flag is off.");
  const checked = checkCustomOrderQuote(raw);
  if (!checked.ok) return fail("invalid_quote", checked.message, checked.field);
  const result = await db().$transaction(async (tx): Promise<CustomOrderActionResult> => {
    const order = await lockOrder(tx, orderId);
    if (!order) return fail("not_found", "That Custom Order does not exist.");
    const action = order.status === "quoted" ? "replace_quote" : "issue_quote";
    const transition = transitionCustomOrder(order.status as CustomOrderStatus, action);
    if (!transition.ok) return fail(transition.code, transition.message);
    const progress = await approvedProgress(tx, order.personId);
    const price = calculateCustomQuote({ baseOre: checked.value.baseOre, tracks: checked.value.tracks, approvedHours: progress.hours, requisitionEligible: checked.value.requisitionEligible });
    if (!price.ok) return fail(price.code, price.message);
    const previous = await tx.customOrderQuote.findFirst({ where: { orderId }, orderBy: { version: "desc" }, select: { version: true } });
    const version = (previous?.version ?? 0) + 1;
    const quote = await tx.customOrderQuote.create({
      data: {
        orderId,
        version,
        exactItem: checked.value.exactItem,
        baseOre: price.baseOre,
        tracks: [...price.tracks],
        discountPercent: price.discountPercent,
        priceWithoutRequisitionOre: price.priceWithoutRequisitionOre,
        requisitionEligible: price.requisitionEligible,
        priceWithRequisitionOre: price.priceWithRequisitionOre,
        discountNote: checked.value.discountNote,
        requisitionNote: checked.value.requisitionNote,
        deliveryTerms: checked.value.deliveryTerms,
        createdById: actorId,
      },
      select: { id: true },
    });
    const moved = await tx.customOrder.updateMany({
      where: { id: orderId, status: order.status, currentQuoteId: order.currentQuoteId },
      data: { status: transition.status, currentQuoteId: quote.id },
    });
    if (moved.count !== 1) throw new Error("Custom Order quote raced another reviewer update.");
    await tx.customOrderEvent.create({ data: { orderId, fromStatus: order.status, toStatus: transition.status, actorId, actorType: "reviewer", note: `Quote version ${version} issued. ${checked.value.discountNote}`, quoteVersion: version } });
    await recordAudit(tx, {
      actorId,
      action: "custom_order.quote_issued",
      targetType: "CustomOrder",
      targetId: orderId,
      reason: `Issued quote version ${version}. ${checked.value.discountNote}`,
      before: { status: order.status, quoteId: order.currentQuoteId },
      after: { status: transition.status, quoteId: quote.id, version, baseOre: price.baseOre, priceWithoutRequisitionOre: price.priceWithoutRequisitionOre },
    });
    return { ok: true, id: orderId, personId: order.personId, quoteVersion: version };
  });
  if (result.ok && result.personId) await notifyBuilder(result.personId, orderId, "Custom Order quote ready", "Review the quote and its delivery terms before responding.");
  return result;
}

export async function resubmitCustomOrder(
  input: { orderId: string; personId: string; request: Record<string, unknown> },
  env: Record<string, string | undefined> = process.env,
): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders are paused while the feature flag is off.");
  const checked = checkCustomOrderRequest(input.request);
  if (!checked.ok) return fail("invalid_request", checked.message, checked.field);
  const result = await db().$transaction(async (tx): Promise<CustomOrderActionResult> => {
    const order = await lockOrder(tx, input.orderId);
    if (!order || order.personId !== input.personId) return fail("not_found", "That Custom Order does not exist.");
    const transition = transitionCustomOrder(order.status as CustomOrderStatus, "resubmit");
    if (!transition.ok) return fail(transition.code, transition.message);
    const progress = await approvedProgress(tx, input.personId);
    const permission = canSubmitCustomOrder({ enabled: true, eligibility: requestEligibility({ approvedProjectCount: progress.count, trackHours: progress.hours }) });
    if (!permission.ok) return fail(permission.code, permission.message);
    const moved = await tx.customOrder.updateMany({
      where: { id: order.id, personId: input.personId, status: order.status },
      data: { ...checked.value, status: transition.status, currentQuoteId: null },
    });
    if (moved.count !== 1) return fail("changed", "This Custom Order changed. Reload it before resubmitting.");
    await tx.customOrderEvent.create({ data: { orderId: order.id, fromStatus: order.status, toStatus: transition.status, actorId: input.personId, actorType: "participant", note: "Request details updated and resubmitted." } });
    await recordAudit(tx, {
      actorId: input.personId,
      action: "custom_order.resubmitted",
      targetType: "CustomOrder",
      targetId: order.id,
      reason: "Builder updated and resubmitted a Custom Order request.",
      before: { status: order.status },
      after: { status: transition.status },
    });
    return { ok: true, id: order.id, personId: input.personId };
  });
  if (result.ok) await notifyBuilder(input.personId, input.orderId, "Custom Order updates received", "Your updated request is waiting for staff review.");
  return result;
}

export async function declineCustomOrderQuote(input: { orderId: string; personId: string; quoteId: string }, env: Record<string, string | undefined> = process.env): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders are paused while the feature flag is off.");
  const result = await db().$transaction(async (tx): Promise<CustomOrderActionResult> => {
    const order = await lockOrder(tx, input.orderId);
    if (!order || order.personId !== input.personId) return fail("not_found", "That Custom Order does not exist.");
    if (order.currentQuoteId !== input.quoteId || !order.currentQuote) return fail("stale_quote", "This quote changed. Review the latest quote before responding.");
    const transition = transitionCustomOrder(order.status as CustomOrderStatus, "decline_quote");
    if (!transition.ok) return fail(transition.code, transition.message);
    const moved = await tx.customOrder.updateMany({
      where: { id: order.id, personId: input.personId, status: order.status, currentQuoteId: input.quoteId },
      data: { status: transition.status },
    });
    if (moved.count !== 1) return fail("changed", "This Custom Order changed. Reload it before responding.");
    const note = `Builder declined quote version ${order.currentQuote.version}. No Ore was charged.`;
    await tx.customOrderEvent.create({ data: { orderId: order.id, fromStatus: order.status, toStatus: transition.status, actorId: input.personId, actorType: "participant", note, quoteVersion: order.currentQuote.version } });
    await recordAudit(tx, {
      actorId: input.personId,
      action: "custom_order.quote_declined",
      targetType: "CustomOrder",
      targetId: order.id,
      reason: note,
      before: { status: order.status, quoteId: input.quoteId },
      after: { status: transition.status, quoteId: input.quoteId, oreCharged: 0 },
    });
    return { ok: true, id: order.id, personId: input.personId };
  });
  if (result.ok) await notifyBuilder(input.personId, input.orderId, "Custom Order quote declined", "Your request is closed. No Ore was charged.");
  return result;
}

function acceptanceTx(tx: Prisma.TransactionClient, personId: string): AcceptCustomOrderTx {
  return {
    async loadOrderForUpdate(orderId) {
      await tx.$queryRaw`SELECT "id" FROM "CustomOrder" WHERE "id" = ${orderId} FOR UPDATE`;
      const row = await tx.customOrder.findFirst({
        where: { id: orderId, personId },
        select: {
          id: true,
          personId: true,
          status: true,
          currentQuoteId: true,
          currentQuote: { select: { id: true, version: true, exactItem: true, baseOre: true, tracks: true, discountPercent: true, priceWithoutRequisitionOre: true, requisitionEligible: true, priceWithRequisitionOre: true } },
          acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true } },
        },
      });
      if (!row) return null;
      const quote: CustomOrderQuoteSnapshot | null = row.currentQuote ? {
        ...row.currentQuote,
        tracks: row.currentQuote.tracks.filter((track): track is Track => TRACKS.includes(track as Track)),
      } : null;
      const track = row.acceptance?.requisitionTrack;
      return {
        id: row.id,
        personId: row.personId,
        status: row.status as CustomOrderStatus,
        currentQuoteId: row.currentQuoteId,
        currentQuote: quote,
        acceptance: row.acceptance ? { ...row.acceptance, requisitionTrack: TRACKS.includes(track as Track) ? track as Track : null } : null,
      };
    },
    async confirmedOre(buyerId) {
      const groups = await tx.ledgerEntry.groupBy({ by: ["status"], where: { personId: buyerId }, _sum: { amountOre: true } });
      return balances(groups.map((group) => ({ status: group.status, amountOre: group._sum.amountOre ?? 0 }))).confirmed;
    },
    async availableRequisitions(buyerId) {
      return availableRequisitionsFor(tx, buyerId);
    },
    async moveToAccepted(orderId, quoteId) {
      const moved = await tx.customOrder.updateMany({ where: { id: orderId, personId, status: "quoted", currentQuoteId: quoteId }, data: { status: "accepted" } });
      return moved.count === 1;
    },
    async createAcceptance(input) {
      await tx.customOrderAcceptance.create({ data: { customOrderId: input.orderId, personId: input.personId, quoteId: input.quoteId, totalOre: input.totalOre, requisitionTrack: input.requisitionTrack } });
    },
    async recordRequisitionUse(buyerId, track) {
      await tx.requisitionUse.create({ data: { personId: buyerId, track } });
    },
    async appendLedger(buyerId, entry) {
      await tx.ledgerEntry.create({ data: { personId: buyerId, ...entry, confirmedAt: new Date() } });
    },
    async createEvent(input) {
      await tx.customOrderEvent.create({ data: { orderId: input.orderId, fromStatus: input.fromStatus, toStatus: input.toStatus, actorId: personId, actorType: "participant", quoteVersion: input.quoteVersion, note: input.note } });
    },
    async recordAudit(input) {
      await recordAudit(tx, { actorId: input.actorId, action: "custom_order.accepted", targetType: "CustomOrder", targetId: input.orderId, reason: input.reason, before: input.before, after: input.after });
    },
  };
}

export async function acceptCustomOrder(input: { orderId: string; personId: string; quoteId: string; useRequisition: boolean }, env: Record<string, string | undefined> = process.env): Promise<CustomOrderActionResult> {
  if (!customOrdersEnabled(env)) return fail("feature_off", "Custom Orders are paused while the feature flag is off.");
  // Null when the account is missing or banned: the transaction then writes nothing.
  const result = await db().$transaction(async (tx) => {
    if (!(await lockPerson(tx, input.personId))) return null;
    return acceptCustomOrderQuote(acceptanceTx(tx, input.personId), input);
  }, { timeout: 15_000 });
  if (!result) return fail("account_unavailable", "This account cannot accept a Custom Order right now.");
  if (result.ok && !result.alreadyAccepted) {
    await notifyBuilder(input.personId, input.orderId, "Custom Order accepted", `${result.totalOre.toLocaleString("en-US")} Ore was debited from your confirmed balance.`);
    return { ok: true, id: input.orderId, totalOre: result.totalOre, alreadyAccepted: false };
  }
  return result.ok ? { ok: true, id: input.orderId, totalOre: result.totalOre, alreadyAccepted: true } : result;
}

const quoteSelect = {
  id: true,
  version: true,
  exactItem: true,
  baseOre: true,
  tracks: true,
  discountPercent: true,
  priceWithoutRequisitionOre: true,
  requisitionEligible: true,
  priceWithRequisitionOre: true,
  discountNote: true,
  requisitionNote: true,
  deliveryTerms: true,
  createdById: true,
  createdAt: true,
} as const;

const participantOrderSelect = {
  id: true,
  itemName: true,
  status: true,
  country: true,
  createdAt: true,
  updatedAt: true,
  currentQuote: { select: quoteSelect },
  quotes: { orderBy: { version: "asc" as const }, select: quoteSelect },
  events: { orderBy: { createdAt: "asc" as const }, select: { id: true, fromStatus: true, toStatus: true, actorType: true, note: true, quoteVersion: true, createdAt: true } },
  acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true, acceptedAt: true } },
} as const;

export async function listCustomOrdersForParticipant(personId: string) {
  return db().customOrder.findMany({ where: { personId }, orderBy: { updatedAt: "desc" }, select: participantOrderSelect });
}

export async function customOrderForParticipant(personId: string, orderId: string) {
  return db().customOrder.findFirst({ where: { id: orderId, personId }, select: { ...participantOrderSelect, supplierUrl: true, specifications: true, technicalUse: true, projectUrl: true } });
}

export async function listCustomOrdersForStaff() {
  const rows = await db().customOrder.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      personId: true,
      itemName: true,
      supplierUrl: true,
      specifications: true,
      technicalUse: true,
      projectUrl: true,
      country: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      currentQuote: { select: quoteSelect },
      quotes: { orderBy: { version: "asc" }, select: quoteSelect },
      events: { orderBy: { createdAt: "asc" }, select: { id: true, fromStatus: true, toStatus: true, actorType: true, note: true, quoteVersion: true, createdAt: true } },
      acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true, acceptedAt: true } },
    },
  });
  const people = await db().person.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.personId))] } }, select: { id: true, displayName: true, handle: true } });
  const byId = new Map(people.map((person) => [person.id, person]));
  return rows.map((row) => ({ ...row, participant: byId.get(row.personId) ?? null }));
}

export async function customOrderForStaff(orderId: string) {
  const row = await db().customOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      personId: true,
      itemName: true,
      supplierUrl: true,
      specifications: true,
      technicalUse: true,
      projectUrl: true,
      country: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      currentQuoteId: true,
      currentQuote: { select: quoteSelect },
      quotes: { orderBy: { version: "asc" }, select: quoteSelect },
      events: { orderBy: { createdAt: "asc" }, select: { id: true, fromStatus: true, toStatus: true, actorId: true, actorType: true, note: true, quoteVersion: true, createdAt: true } },
      acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true, acceptedAt: true } },
    },
  });
  if (!row) return null;
  const participant = await db().person.findUnique({ where: { id: row.personId }, select: { id: true, displayName: true, handle: true } });
  return { ...row, participant };
}
