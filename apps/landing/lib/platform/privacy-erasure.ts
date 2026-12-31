// Server-only account erasure. Each request is finalized in one database transaction per person; media paths are snapshotted under
// the journal lock and physical files are removed after the database commit.
import { clipOutbox, noticeKind } from "./bot/outbox";
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { purgeErasedAirtableRows } from "./airtable-submit";
import { recordAudit } from "./audit";
import { deleteBotDataForSlackIdInTransaction } from "./bot/erasure-data";
import { ORDER_ALERT_KIND } from "./bot/order-alerts";
import { db } from "./db";
import { clipText, TITLE_MAX } from "./notifications";
import { erasedBanHash, hasStandingBan } from "./erased-ban";
import { revokeStoredHackatimeGrant, type StoredHackatimeTokens } from "./hackatime/oauth-data";
import { lockProjectJournal } from "./journal-lock";
import { removeImage, removeNoteImages } from "./media-store";
import { erasureGraceDays, isErasureEligible } from "./privacy";
import { HOUR_CREDIT_KINDS, releasePendingFor } from "./project-credit-data";
import { creditEntries } from "./team-credit";
import { scrubKeptBanReasons } from "./scrub-identity";

type Tx = Prisma.TransactionClient;
type Client = Pick<PrismaClient, "$transaction">;
// One query per ticket, notification, team project and stored leaderboard day: an account with history runs well past Prisma's
// five-second default, and a timed-out erasure would fail the same way on every retry.
const ERASURE_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;
type Dependencies = {
  client: Client;
  removeMedia: typeof removeImage;
  revokeHackatime: (tokens: StoredHackatimeTokens) => Promise<unknown>;
};
type ErasureReferences = {
  apiKeyIds: string[];
  projectIds: string[];
  journalIds: string[];
  orderIds: string[];
  customOrderIds: string[];
  reportIds: string[];
  ticketIds: string[];
  slackId: string | null;
};

export type DueErasureRequest = {
  id: string;
  personId: string;
  status: string;
  requestedAt: Date;
  scheduledFor: Date;
};

export async function listDueErasureRequests(
  now: Date,
  graceDays = erasureGraceDays(),
): Promise<DueErasureRequest[]> {
  const rows = await db().erasureRequest.findMany({
    where: { status: "requested", scheduledFor: { lte: now } },
    orderBy: { scheduledFor: "asc" },
    select: { id: true, personId: true, status: true, requestedAt: true, scheduledFor: true },
  });
  return rows.filter((row) => isErasureEligible(row, now, graceDays));
}

async function personMediaProjectIds(tx: Tx, personId: string): Promise<string[]> {
  const [projects, entries] = await Promise.all([
    tx.project.findMany({ where: { ownerId: personId }, select: { id: true } }),
    tx.journalEntry.findMany({ where: { authorId: personId }, select: { projectId: true } }),
  ]);
  return [...new Set([...projects.map((row) => row.id), ...entries.map((row) => row.projectId)])].sort();
}

// What to remove from disk once the rows are gone: journal files by path, and reviewer note screenshots by project.
type PersonMedia = { paths: string[]; ownedProjectIds: string[] };
const NO_MEDIA: PersonMedia = { paths: [], ownedProjectIds: [] };

async function personMedia(tx: Tx, personId: string): Promise<PersonMedia> {
  const rows = await tx.journalMedia.findMany({
    where: { OR: [{ project: { ownerId: personId } }, { entry: { authorId: personId } }] },
    select: { path: true },
  });
  const owned = await tx.project.findMany({ where: { ownerId: personId }, select: { id: true } });
  return { paths: rows.map((row) => row.path), ownedProjectIds: owned.map((project) => project.id) };
}

// The person's hour credit on ships someone else owns (team credit). Their journal entries are deleted with the account, so their
// minutes stop counting for the ship: its approved total drops by what their approved entries kept, so the next update and the
// owner's progress are measured against the work that is left, and any pending Ore they were recommended is reversed with a new
// row (the ledger is append-only). Confirmed Ore stays on their anonymized rows. Their own projects are deleted, as before.
// Runs before the ledger rows lose their project link and before the entries are deleted.
async function releaseTeamCredit(tx: Tx, personId: string, now: Date): Promise<void> {
  const journals = await tx.journalEntry.findMany({
    where: { authorId: personId, project: { ownerId: { not: personId } } },
    select: { projectId: true, hours: true, status: true, reviewAction: true, keptMinutes: true, totalCutMinutes: true },
  });
  const pending = await tx.ledgerEntry.findMany({
    where: { personId, status: "pending", kind: { in: [...HOUR_CREDIT_KINDS] }, project: { ownerId: { not: personId } } },
    select: { projectId: true },
  });
  const projectIds = [...new Set([...journals.map((entry) => entry.projectId), ...pending.map((row) => row.projectId ?? "")])].filter(Boolean).sort();
  for (const projectId of projectIds) {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, title: true } });
    if (!project) continue;
    await releasePendingFor(tx, project, [personId], "Pending Ore released: the author's account was erased", now);
    const approved = journals
      .filter((entry) => entry.projectId === projectId && entry.status === "approved")
      .map((entry) => ({ authorId: personId, minutes: Math.round(entry.hours * 60), status: entry.status, reviewAction: entry.reviewAction, keptMinutes: entry.keptMinutes, cut: entry.totalCutMinutes }));
    // A lowered verdict total already left their part of it out of the ship's approved total.
    const kept = approved.reduce((sum, entry) => sum + Math.max(0, (creditEntries([entry])[0]?.keptMinutes ?? 0) - entry.cut), 0);
    if (kept > 0) await tx.$executeRaw`UPDATE "Project" SET "approvedMinutes" = GREATEST(0, "approvedMinutes" - ${kept}) WHERE "id" = ${projectId}`;
  }
}

// Notifications and Slack messages other people hold that start with this person's handle (follows, invites, referrals) or link to
// their profile. An older handle, from before a rename, is not on record and cannot be found.
const HANDLE_TITLE_KINDS = ["follow", "collab-invite", "collab-accepted", "referral-qualified"];

async function scrubHandleFromNotifications(tx: Tx, handle: string): Promise<void> {
  const prefix = `${handle} `;
  const profile = `/dashboard/builders/${handle}`;
  const rows = await tx.notification.findMany({
    where: { OR: [{ href: profile }, { kind: { in: HANDLE_TITLE_KINDS }, title: { startsWith: prefix } }] },
    select: { id: true, kind: true, title: true, href: true },
  });
  for (const row of rows) {
    // Checked here as well: the database reads "_" in a handle as a wildcard.
    const named = HANDLE_TITLE_KINDS.includes(row.kind) && row.title.startsWith(prefix);
    if (!named && row.href !== profile) continue;
    await tx.notification.update({
      where: { id: row.id },
      data: {
        title: named ? clipText(`A deleted builder ${row.title.slice(prefix.length)}`, TITLE_MAX) : row.title,
        href: row.href === profile ? null : row.href,
      },
    });
  }
  // The same words wait in the bot's outbox until a week after they are sent.
  const messages = await tx.botOutbox.findMany({
    where: { OR: [{ href: profile }, { kind: { in: HANDLE_TITLE_KINDS.map(noticeKind) }, text: { startsWith: prefix } }] },
    select: { id: true, kind: true, text: true, href: true },
  });
  const named = new Set(HANDLE_TITLE_KINDS.map(noticeKind));
  for (const row of messages) {
    const says = named.has(row.kind) && row.text.startsWith(prefix);
    if (!says && row.href !== profile) continue;
    await tx.botOutbox.update({
      where: { id: row.id },
      data: {
        text: says ? clipOutbox(`A deleted builder ${row.text.slice(prefix.length)}`) : row.text,
        href: row.href === profile ? null : row.href,
      },
    });
  }
}

async function scrubTickets(tx: Tx, personId: string, slackId: string | null): Promise<void> {
  const tickets = await tx.ticket.findMany({
    where: { OR: [{ authorPersonId: personId }, ...(slackId ? [{ authorSlackId: slackId }] : [])] },
    select: { id: true },
  });
  const ticketIds = tickets.map(({ id }) => id);
  for (const ticket of tickets) {
    await tx.ticket.update({
      where: { id: ticket.id },
      data: {
        channelId: "erased",
        messageTs: `erased-${ticket.id}`,
        authorSlackId: "erased",
        authorPersonId: personId,
        title: null,
        text: "Account erased",
        claimedBy: null,
        closedBy: null,
      },
    });
  }
  if (ticketIds.length) {
    await tx.ticketMessage.updateMany({
      where: { ticketId: { in: ticketIds } },
      data: { text: "Account erased", authorSlackId: null, slackTs: null },
    });
    const ticketKinds = ticketIds.flatMap((id) => [`ticket-reply:${id}`, `ticket-resolved:${id}`]);
    await tx.botOutbox.deleteMany({ where: { kind: { in: ticketKinds } } });
  }
  if (slackId) {
    await tx.ticketMessage.updateMany({
      where: { authorSlackId: slackId },
      data: { text: "Account erased", authorSlackId: null, slackTs: null },
    });
    await tx.ticket.updateMany({
      where: { OR: [{ claimedBy: slackId }, { closedBy: slackId }] },
      data: { claimedBy: null, closedBy: null },
    });
  }
}

async function deletePersonalRows(tx: Tx, personId: string): Promise<void> {
  await tx.roleGrant.deleteMany({ where: { personId } });
  await tx.session.deleteMany({ where: { personId } });
  await tx.apiKey.deleteMany({ where: { personId } });
  await tx.mcpToken.deleteMany({ where: { personId } });
  await tx.hackatimeLink.deleteMany({ where: { personId } });
  await tx.hackatimeOAuthAttempt.deleteMany({ where: { personId } });
  await tx.hackatimeProject.deleteMany({ where: { personId } });
  await tx.hoursDay.deleteMany({ where: { personId } });
  await tx.shipHoursDay.deleteMany({ where: { personId } });
  await tx.projectBookmark.deleteMany({ where: { personId } });
  await tx.projectKudos.deleteMany({ where: { personId } });
  await tx.shopSave.deleteMany({ where: { personId } });
  await tx.toolbeltBlock.deleteMany({ where: { OR: [{ makerId: personId }, { blockedId: personId }] } });
  await tx.block.deleteMany({ where: { OR: [{ blockerId: personId }, { blockedId: personId }] } });
  await tx.pollVote.deleteMany({ where: { personId } });
  await tx.notification.deleteMany({ where: { personId } });
  await tx.notificationPref.deleteMany({ where: { personId } });
  await tx.staffSetting.deleteMany({ where: { personId } });
  await tx.follow.deleteMany({ where: { OR: [{ followerId: personId }, { followeeId: personId }] } });
  await tx.projectCollaborator.deleteMany({ where: { personId } });
  await tx.referral.deleteMany({ where: { OR: [{ referrerId: personId }, { referredId: personId }] } });
  await tx.eventRsvp.deleteMany({ where: { personId } });
  await tx.projectComment.deleteMany({ where: { authorId: personId } });
  await tx.journalEntry.deleteMany({ where: { authorId: personId } });
  await tx.project.deleteMany({ where: { ownerId: personId } });
  await tx.reviewDraft.deleteMany({ where: { byId: personId } });
  await tx.impersonation.deleteMany({ where: { OR: [{ actorId: personId }, { subjectId: personId }] } });
  await tx.formSubmission.deleteMany({ where: { personId } });
  await tx.reportViewer.deleteMany({ where: { viewerId: personId } });
}

async function loadErasureReferences(tx: Tx, personId: string, slackId: string | null): Promise<ErasureReferences> {
  const apiKeys = await tx.apiKey.findMany({ where: { personId }, select: { id: true } });
  const projects = await tx.project.findMany({ where: { ownerId: personId }, select: { id: true } });
  const journals = await tx.journalEntry.findMany({ where: { authorId: personId }, select: { id: true } });
  const ownedOrders = await tx.shopOrder.findMany({ where: { personId }, select: { id: true } });
  const shippedOrders = await tx.shopOrder.findMany({ where: { shippedById: personId }, select: { id: true } });
  const customOrders = await tx.customOrder.findMany({ where: { personId }, select: { id: true } });
  const projectIds = projects.map(({ id }) => id);
  const journalIds = journals.map(({ id }) => id);
  const orderIds = [...new Set([...ownedOrders, ...shippedOrders].map(({ id }) => id))];
  const reportTargets = [personId, ...projectIds, ...journalIds];
  const reports = await tx.report.findMany({
    where: { OR: [{ reporterId: personId }, { targetId: { in: reportTargets } }, { resolvedById: personId }] },
    select: { id: true },
  });
  const tickets = await tx.ticket.findMany({
    where: { OR: [{ authorPersonId: personId }, ...(slackId ? [{ authorSlackId: slackId }] : [])] },
    select: { id: true },
  });
  return {
    apiKeyIds: apiKeys.map(({ id }) => id),
    projectIds,
    journalIds,
    orderIds,
    customOrderIds: customOrders.map(({ id }) => id),
    reportIds: reports.map(({ id }) => id),
    ticketIds: tickets.map(({ id }) => id),
    slackId,
  };
}

function scrubLeaderboardData(data: Prisma.JsonValue, personId: string): Prisma.InputJsonValue | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Prisma.JsonObject;
  if (!Array.isArray(record.rows)) return null;
  const rows = record.rows as Prisma.JsonValue[];
  const filtered = rows.filter((row) => !row || typeof row !== "object" || Array.isArray(row) || (row as Prisma.JsonObject).personId !== personId);
  if (filtered.length === rows.length) return null;
  const ranked = filtered.map((row, index) => row && typeof row === "object" && !Array.isArray(row) ? { ...row, rank: index + 1 } : row);
  return { ...record, rows: ranked } as Prisma.InputJsonValue;
}

async function scrubStatSnapshots(tx: Tx, personId: string): Promise<void> {
  const rows = await tx.statSnapshot.findMany({
    where: { kind: { in: ["leaderboard-week", "leaderboard-all"] } },
    select: { day: true, kind: true, data: true },
  });
  for (const row of rows) {
    const data = scrubLeaderboardData(row.data, personId);
    if (data) await tx.statSnapshot.updateMany({ where: { day: row.day, kind: row.kind }, data: { data } });
  }
}

async function redactReports(tx: Tx, personId: string, references: ErasureReferences): Promise<void> {
  const rows = await tx.report.findMany({
    where: { id: { in: [...references.reportIds] } },
    select: { id: true, reporterId: true, targetType: true, targetId: true, resolvedById: true },
  });
  for (const row of rows) {
    const targetErased = [personId, ...references.projectIds, ...references.journalIds].includes(row.targetId);
    await tx.report.update({
      where: { id: row.id },
      data: {
        reporterId: row.reporterId === personId ? null : row.reporterId,
        targetType: targetErased ? "erased" : row.targetType,
        targetId: targetErased ? "erased" : row.targetId,
        resolvedById: row.resolvedById === personId ? null : row.resolvedById,
        detail: "",
        anonymous: true,
      },
    });
  }
}

function rateLimitKeys(personId: string, apiKeyIds: readonly string[], slackId: string | null): { key: string }[] {
  const keys = [
    { key: `export:${personId}:day` },
    ...apiKeyIds.flatMap((id) => [{ key: `api-key:${id}:minute` }, { key: `api-key:${id}:day` }]),
  ];
  if (slackId) keys.push({ key: `outbox-dm:to:${slackId}:minute` });
  return keys;
}

async function redactRetainedRows(
  tx: Tx,
  personId: string,
  now: Date,
  references: ErasureReferences,
  banned: boolean,
): Promise<void> {
  // Keep the accepted quote and status history, but remove participant-entered request details and event notes.
  await tx.customOrder.updateMany({
    where: { personId },
    data: { itemName: null, supplierUrl: null, specifications: null, technicalUse: null, projectUrl: null, country: null, shipTo: null, trackingNumber: null, carrier: null },
  });
  await tx.customOrder.updateMany({ where: { claimedById: personId }, data: { claimedById: null } });
  // A personal shop item stays reserved (clearing that would publish it) but is removed and loses its words.
  await tx.shopItem.updateMany({ where: { reservedForId: personId }, data: { name: "Removed item", blurb: "", active: false, deletedAt: now } });
  await tx.customOrderEvent.updateMany({ where: { orderId: { in: [...references.customOrderIds] } }, data: { note: "Account erased" } });
  await tx.customOrderEvent.updateMany({ where: { actorId: personId }, data: { actorId: "system", note: "Account erased" } });
  await tx.customOrderQuote.updateMany({ where: { createdById: personId }, data: { createdById: "system" } });
  await tx.ledgerEntry.updateMany({ where: { personId }, data: { reason: "Account erased", projectId: null } });
  await tx.staffPay.updateMany({ where: { personId }, data: { reason: "Account erased" } });
  await tx.shopOrder.updateMany({
    where: { personId },
    data: { region: null, shipTo: null, trackingNumber: null, carrier: null, supplier: null, shippedById: null, note: null, cancelReason: null, deliveryCode: null },
  });
  await tx.shopOrder.updateMany({ where: { shippedById: personId }, data: { shippedById: null } });
  await tx.orderStatusEvent.updateMany({ where: { actorId: personId }, data: { actorId: null } });
  await tx.fulfiller.updateMany({ where: { personId }, data: { alertsOn: false } });
  // A shop order they claimed but had not bought goes back to the queue, so it can be claimed or cancelled again. A bought one stays
  // for a lead to take over, as when a claim is released by hand (fulfilment-data.ts unclaimOrder).
  await tx.fulfillmentCommitment.updateMany({ where: { fulfillerId: personId, doneAt: null, order: { status: "placed" } }, data: { doneAt: now } });
  await tx.fulfiller.updateMany({ where: { addedById: personId }, data: { addedById: "system" } });
  // Invitations sent to other builders survive this person's erasure, so remove the scalar inviter reference from those rows.
  await tx.projectCollaborator.updateMany({ where: { invitedById: personId }, data: { invitedById: "erased" } });
  await tx.auditEvent.updateMany({
    where: { OR: [
      { actorId: personId },
      ...(references.slackId ? [{ actorId: `slack:${references.slackId}` }, { targetId: references.slackId }] : []),
      { targetId: { in: [personId, ...references.apiKeyIds, ...references.projectIds, ...references.journalIds, ...references.orderIds, ...references.customOrderIds, ...references.reportIds] } },
      { targetId: { in: references.ticketIds } },
    ] },
    data: { actorId: "system", targetType: "erasure", targetId: "account", reason: "Account data erased", before: Prisma.DbNull, after: Prisma.DbNull },
  });
  await tx.ageException.updateMany({
    where: { OR: [{ personId }, { grantedById: personId }, { projectId: { in: [...references.projectIds] } }] },
    data: { reason: "Account erased", projectId: null },
  });
  // A ban that still holds keeps its reason, with the person's name already taken out (scrub-identity.ts): whoever handles an
  // appeal has to see what was decided.
  const ownBans = banned ? { personId, liftedAt: { not: null } } : { personId };
  await tx.ban.updateMany({ where: { OR: [ownBans, { bannedById: personId }, { liftedById: personId }] }, data: { reason: "Account erased" } });
  await tx.banProposal.updateMany({
    where: { OR: [{ personId }, { proposedById: personId }, { decidedById: personId }, { projectId: { in: [...references.projectIds] } }] },
    data: { reason: "Account erased", projectId: null },
  });
  await tx.violation.updateMany({ where: { OR: [{ personId }, { createdById: personId }] }, data: { note: "Account erased" } });
  await tx.modAction.updateMany({ where: { OR: [{ actorId: personId }, { personId }] }, data: { detail: "Account erased" } });
  await tx.selfReviewException.updateMany({
    where: { OR: [{ personId }, { grantedById: personId }, { projectId: { in: [...references.projectIds] } }] },
    data: { reason: "Account erased", projectId: null },
  });
  await redactReports(tx, personId, references);
  await tx.news.updateMany({ where: { authorId: personId }, data: { authorId: "system" } });
  await tx.event.updateMany({ where: { createdById: personId }, data: { createdById: null } });
  await scrubStatSnapshots(tx, personId);
  await tx.person.update({
    where: { id: personId },
    data: {
      email: `erased-${randomUUID()}@invalid.invalid`,
      displayName: "Deleted account",
      // A standing ban stays on the tombstone, where it can still be lifted (erased-ban.ts).
      ...(banned ? {} : { bannedAt: null, banReason: null }),
      createdAt: now,
      handle: null,
      bio: null,
      avatar: Prisma.DbNull,
      hcaId: null,
      birthday: null,
      sealedBirthday: null,
      sealedAddress: null,
      legalName: null,
      verificationStatus: null,
      hcaSyncedAt: null,
      hcaHasAddress: null,
      statsVisible: false,
      slackId: null,
    },
  });
}

async function completeRequest(tx: Tx, personId: string, now: Date): Promise<void> {
  await tx.erasureRequest.updateMany({
    where: { personId, status: "requested" },
    data: { status: "done", completedAt: now },
  });
  await recordAudit(tx, {
    actorId: "system",
    action: "person.erasure_completed",
    targetType: "system",
    targetId: "account-erasure",
    reason: "A scheduled account erasure was completed.",
  });
}

export async function completeErasureRequest(
  input: { requestId: string; now: Date; graceDays?: number },
  overrides: Partial<Dependencies> = {},
): Promise<boolean> {
  const client = overrides.client ?? db();
  const removeMedia = overrides.removeMedia ?? removeImage;
  const revokeHackatime = overrides.revokeHackatime ?? revokeStoredHackatimeGrant;
  const graceDays = input.graceDays ?? erasureGraceDays();
  // The Hackatime tokens are read inside the transaction that deletes them, and revoked upstream only after it commits: no
  // provider call holds the row locks, and a request that is not completed revokes nothing.
  const outcome = await client.$transaction(async (tx): Promise<{ done: boolean; hackatime: StoredHackatimeTokens | null; media: PersonMedia }> => {
    let hackatime: StoredHackatimeTokens | null = null;
    const request = await tx.erasureRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, personId: true, status: true, requestedAt: true, scheduledFor: true },
    });
    if (!request || !isErasureEligible(request, input.now, graceDays)) return { done: false, hackatime, media: NO_MEDIA };

    // Match upload order: take every affected project's journal lock in a stable order before row locks, media paths, or cascades.
    const lockedProjectIds = await personMediaProjectIds(tx, request.personId);
    for (const projectId of lockedProjectIds) await lockProjectJournal(tx, projectId);
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${request.personId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "ErasureRequest" WHERE "id" = ${request.id} FOR UPDATE`;
    const lockedRequest = await tx.erasureRequest.findUnique({
      where: { id: request.id },
      select: { id: true, personId: true, status: true, requestedAt: true, scheduledFor: true },
    });
    if (!lockedRequest || !isErasureEligible(lockedRequest, input.now, graceDays)) return { done: false, hackatime, media: NO_MEDIA };

    const person = await tx.person.findUnique({ where: { id: request.personId }, select: { id: true, slackId: true, hcaId: true, bannedAt: true, handle: true } });
    let media = NO_MEDIA;
    if (person) {
      // A project or journal entry may have committed while the initial lock set was being assembled. The person row lock now
      // prevents more from appearing; retry the request if that changed the set so we never acquire media locks out of order.
      const currentProjectIds = await personMediaProjectIds(tx, person.id);
      if (currentProjectIds.some((projectId) => !lockedProjectIds.includes(projectId))) {
        return { done: false, hackatime, media: NO_MEDIA };
      }
      // A banned account is erased like any other, but its identity must not come back clean. Without the key that hash is made
      // with, the request waits.
      const banned = await hasStandingBan(tx, person.id, person.bannedAt, input.now);
      const identityHash = banned && person.hcaId ? erasedBanHash(person.hcaId) : null;
      if (banned && person.hcaId && !identityHash) {
        console.warn("person.erasure_waiting_for_ban_key");
        return { done: false, hackatime, media: NO_MEDIA };
      }
      // While the name, handle and addresses that may appear in the reason are still here to be found.
      if (banned) await scrubKeptBanReasons(tx, person.id);
      media = await personMedia(tx, person.id);
      const references = await loadErasureReferences(tx, person.id, person.slackId);
      await tx.rateLimitHit.deleteMany({ where: { OR: rateLimitKeys(person.id, references.apiKeyIds, person.slackId) } });
      if (person.slackId) await deleteBotDataForSlackIdInTransaction(tx, person.slackId);
      if (references.customOrderIds.length > 0) {
        await tx.botOutbox.deleteMany({
          where: {
            kind: ORDER_ALERT_KIND,
            OR: references.customOrderIds.map((id) => ({ dedupeKey: { startsWith: `${ORDER_ALERT_KIND}:${id}:` } })),
          },
        });
      }
      // A ship alert that could not be sent stays in the outbox, and it names the builder.
      if (references.projectIds.length > 0) {
        await tx.botOutbox.deleteMany({
          where: {
            kind: "channel-post:ship-alert",
            OR: references.projectIds.map((id) => ({ dedupeKey: { startsWith: `channel-post:ship-alert:${id}:` } })),
          },
        });
      }
      const link = await tx.hackatimeLink.findUnique({
        where: { personId: person.id },
        select: { accessTokenEncrypted: true, refreshTokenEncrypted: true },
      });
      if (link) hackatime = { accessTokenEncrypted: link.accessTokenEncrypted, refreshTokenEncrypted: link.refreshTokenEncrypted };
      await scrubTickets(tx, person.id, person.slackId);
      if (person.handle) await scrubHandleFromNotifications(tx, person.handle);
      await releaseTeamCredit(tx, person.id, input.now);
      await redactRetainedRows(tx, person.id, input.now, references, banned);
      await deletePersonalRows(tx, person.id);
      if (identityHash) {
        await tx.erasedBan.upsert({ where: { identityHash }, create: { identityHash, personId: person.id }, update: { personId: person.id } });
      }
    }
    await completeRequest(tx, request.personId, input.now);
    return { done: true, hackatime, media };
  }, ERASURE_TRANSACTION);
  // Database rows and the request are committed before touching storage. Failures are best-effort and logged without a path.
  if (outcome.done) {
    const removals = [
      ...outcome.media.paths.map((path) => () => removeMedia(path)),
      ...outcome.media.ownedProjectIds.map((projectId) => () => removeNoteImages(projectId)),
    ];
    for (const remove of removals) {
      try {
        await remove();
      } catch {
        console.warn("person.erasure_media_cleanup_failed");
      }
    }
  }
  // Their rows in Airtable. Also after the commit; a row that stays is tried again by the erasure job.
  if (outcome.done) await purgeErasedAirtableRows();
  // Best effort: the only stored copy of the tokens is already gone, so a failed revoke leaves a grant nobody holds.
  if (outcome.done && outcome.hackatime) await revokeHackatime(outcome.hackatime).catch(() => undefined);
  return outcome.done;
}
