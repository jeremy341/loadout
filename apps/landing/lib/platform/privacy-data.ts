// Privacy reads and writes. Server only (uses the database). The rules are in privacy.ts.
// These are for a signed-in settings page (a session, not an API key). Nothing here deletes data: an erasure request only waits.
//
// API:
//   buildExport(personId, now?) -> object | null       everything held about the person, as one bundle; null when there is no person
//   requestErasure(personId, now?) -> { ok, scheduledFor } | { ok: false, message }   also revokes every API key at once
//   cancelErasure(personId, now?) -> WriteResult
//   erasureStatus(personId) -> { requestedAt, scheduledFor } | null
//   setStatsVisible(personId, on, now?) -> WriteResult  leaderboards and public stats; audited when it changes
//   WriteResult = { ok: true } | { ok: false, message }
//
// The export keeps the person's own data, including what the Slack bot holds about them (see bot/export.ts). It never includes a key
// or token hash, a session token, a reviewer's note or a staff-only field (hold reasons, lapse addresses, ban reasons). For a shipping
// address it says whether one is held for each order and for how long, not the address itself (SHIPPING_ADDRESS_HELD).
import { birthdayOf } from "./birthday";
import { openShipTo } from "./ship-to";
import { openLegalName } from "./legal-name";
import { recordAudit, type AuditInput } from "./audit";
import { db } from "./db";
import { botExportFor } from "./bot/export-data";
import { canCancelErasure, canRequestErasure, erasureScheduledFor, exportEnvelope, exportedFormSubmission } from "./privacy";

export type WriteResult = { ok: true } | { ok: false; message: string };

// A shipping address is held, sealed, on an open order only (ship-to.ts), and cleared when the order is delivered or cancelled. The
// export says so rather than copying the address into a file an API key can also download: it is the person's own Hack Club Auth
// address, which they can read there.
export const SHIPPING_ADDRESS_HELD =
  "Held, encrypted, for this order until it is delivered or cancelled: a copy of the primary address on your Hack Club Auth account, shown only to the fulfiller who claimed the order and to owners.";

// A link or code is worth money to whoever holds it, so the download says one is held and where to read it.
export const DELIVERY_HELD = "A link or code was sent for this order. Open the order in LOADOUT to read it.";

function shippingAddressNote(sealed: string | null): string | null {
  return sealed ? SHIPPING_ADDRESS_HELD : null;
}

// A reviewer's note is never part of a builder's export, not even on the builder's own projects. Keeping the field list here
// makes that easy to check (privacy-data.test.ts).
export const EXPORT_PROJECT_FIELDS = {
  id: true,
  title: true,
  description: true,
  capabilityStatement: true,
  openSourceLicense: true,
  researchMode: true,
  aiUseCategories: true,
  aiEstimatedPercent: true,
  aiGeneratedDescription: true,
  track: true,
  status: true,
  isUpdate: true,
  approvedMinutes: true,
  changeNote: true,
  repoUrl: true,
  demoUrl: true,
  createdAt: true,
  submittedAt: true,
  firstShippedAt: true,
  archivedAt: true,
  rejectedAt: true,
  rejectReason: true,
  revertedAt: true,
  expeditions: { select: { expeditionId: true, equippedAt: true, unequippedAt: true } },
} as const;

export const EXPORT_JOURNAL_FIELDS = {
  id: true,
  projectId: true,
  title: true,
  body: true,
  hours: true,
  status: true,
  keptMinutes: true,
  totalCutMinutes: true,
  reviewReason: true,
  createdAt: true,
  updatedAt: true,
  editedAt: true,
  media: { select: { kind: true, alt: true, width: true, height: true, byteSize: true, createdAt: true, deletedAt: true } },
} as const;

// One audit row for every data download, from Settings or the API. The actor can differ from the person whose data was
// downloaded when staff are impersonating a builder; the API also records which key asked.
export function dataExportAudit(
  personId: string,
  channel: "settings" | "api",
  actorId: string = personId,
  keyId: string | null = null,
): AuditInput {
  return {
    actorId,
    action: "person.data_exported",
    targetType: "Person",
    targetId: personId,
    reason: "A builder downloaded their own data.",
    after: { channel, keyId },
  };
}

// `personal` false (the API) leaves out the sealed details: legal name, birth date and mailing address come only with the download a
// signed-in person makes in Settings.
export async function buildExport(personId: string, now: Date = new Date(), { personal = true }: { personal?: boolean } = {}): Promise<Record<string, unknown> | null> {
  const person = await db().person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      email: true,
      displayName: true,
      legalName: true,
      handle: true,
      bio: true,
      birthday: true,
      sealedBirthday: true,
      sealedAddress: true,
      hcaId: true,
      verificationStatus: true,
      hcaSyncedAt: true,
      hcaHasAddress: true,
      createdAt: true,
      statsVisible: true,
      slackId: true,
      avatar: true,
    },
  });
  if (!person) return null;

  const [
    projects,
    journal,
    hackatime,
    hours,
    shipHours,
    ledger,
    orders,
    customOrders,
    notifications,
    prefs,
    following,
    followers,
    blocks,
    bookmarks,
    kudos,
    keys,
    collaborations,
    collaboratorInvitations,
    ideas,
    referrals,
    referralsReceived,
    formSubmissions,
    pollVotes,
    eventRsvps,
    projectComments,
    ideaVotes,
    ideaApplications,
    guidelinesAcknowledged,
    requisitionUses,
    hackatimeProjects,
    shopSaves,
    staffSetting,
    toolbeltBlocks,
    supportTickets,
    toolbeltUses,
    reportsFiled,
    mcpTokens,
    airtableSubmissions,
  ] =
    await Promise.all([
      db().project.findMany({
        where: { ownerId: personId },
        orderBy: { createdAt: "asc" },
        select: EXPORT_PROJECT_FIELDS,
      }),
      db().journalEntry.findMany({
        where: { authorId: personId },
        orderBy: { createdAt: "asc" },
        select: EXPORT_JOURNAL_FIELDS,
      }),
      db().hackatimeLink.findUnique({
        where: { personId },
        select: { hackatimeUserId: true, linkedAt: true, lastSyncAt: true, lastStatus: true },
      }),
      db().hoursDay.findMany({
        where: { personId },
        orderBy: { day: "asc" },
        select: { hackatimeName: true, day: true, seconds: true, source: true },
      }),
      db().shipHoursDay.findMany({
        where: { personId },
        orderBy: { day: "asc" },
        select: { projectId: true, hackatimeName: true, day: true, seconds: true },
      }),
      db().ledgerEntry.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { id: true, amountOre: true, status: true, kind: true, reason: true, projectId: true, createdAt: true, confirmedAt: true },
      }),
      db().shopOrder.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: {
          number: true,
          status: true,
          totalOre: true,
          region: true,
          shipTo: true,
          note: true,
          cancelReason: true,
          deliveryCode: true,
          createdAt: true,
          updatedAt: true,
          lines: { select: { itemId: true, option: true, quantity: true, unitOre: true } },
          events: { select: { status: true, at: true } },
        },
      }),
      db().customOrder.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: {
          itemName: true,
          supplierUrl: true,
          specifications: true,
          technicalUse: true,
          projectUrl: true,
          country: true,
          status: true,
          shipTo: true,
          trackingNumber: true,
          carrier: true,
          orderedAt: true,
          shippedAt: true,
          deliveredAt: true,
          createdAt: true,
          updatedAt: true,
          quotes: {
            orderBy: { version: "asc" },
            select: {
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
              createdAt: true,
            },
          },
          events: {
            orderBy: { createdAt: "asc" },
            select: { fromStatus: true, toStatus: true, actorType: true, note: true, quoteVersion: true, createdAt: true },
          },
          acceptance: { select: { quoteId: true, totalOre: true, requisitionTrack: true, acceptedAt: true } },
        },
      }),
      db().notification.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { kind: true, title: true, body: true, href: true, readAt: true, createdAt: true },
      }),
      db().notificationPref.findMany({ where: { personId }, select: { kind: true, enabled: true } }),
      db().follow.findMany({ where: { followerId: personId }, select: { createdAt: true, followee: { select: { handle: true } } } }),
      db().follow.findMany({ where: { followeeId: personId }, select: { createdAt: true, follower: { select: { handle: true } } } }),
      // Only the blocks this person made. Who blocked them is other people's data, so it is not in their export.
      db().block.findMany({ where: { blockerId: personId }, select: { createdAt: true, blocked: { select: { handle: true } } } }),
      db().projectBookmark.findMany({ where: { personId }, select: { projectId: true, createdAt: true } }),
      db().projectKudos.findMany({ where: { personId }, select: { projectId: true, createdAt: true } }),
      db().apiKey.findMany({
        where: { personId },
        select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true, expiresAt: true, revokedAt: true },
      }),
      db().projectCollaborator.findMany({ where: { personId }, select: { projectId: true, status: true, createdAt: true } }),
      db().projectCollaborator.findMany({
        where: { invitedById: personId },
        orderBy: { createdAt: "asc" },
        select: { status: true, createdAt: true, project: { select: { title: true } }, person: { select: { handle: true } } },
      }),
      db().idea.findMany({ where: { authorId: personId }, orderBy: { createdAt: "asc" }, select: { title: true, body: true, status: true, createdAt: true } }),
      db().referral.findMany({ where: { referrerId: personId }, select: { createdAt: true, qualifiedAt: true } }),
      db().referral.findMany({
        where: { referredId: personId },
        select: { createdAt: true, qualifiedAt: true, referrer: { select: { handle: true } } },
      }),
      db().formSubmission.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { formId: true, data: true, createdAt: true, form: { select: { name: true } } },
      }),
      db().pollVote.findMany({
        where: { personId },
        orderBy: { votedAt: "asc" },
        select: { pollId: true, option: true, votedAt: true, poll: { select: { question: true, options: true } } },
      }),
      db().eventRsvp.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, event: { select: { title: true, startsAt: true } } },
      }),
      db().projectComment.findMany({
        where: { authorId: personId },
        orderBy: { createdAt: "asc" },
        select: { body: true, createdAt: true, project: { select: { id: true, title: true } } },
      }),
      db().ideaVote.findMany({
        where: { personId },
        orderBy: { votedAt: "asc" },
        select: { value: true, votedAt: true, idea: { select: { title: true } } },
      }),
      db().ideaCollabApplication.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { message: true, status: true, createdAt: true, idea: { select: { title: true } } },
      }),
      db().guidelinesAck.findMany({ where: { personId }, orderBy: { ackedAt: "asc" }, select: { version: true, ackedAt: true } }),
      db().requisitionUse.findMany({ where: { personId }, orderBy: { usedAt: "asc" }, select: { orderId: true, track: true, usedAt: true, itemId: true, savedOre: true } }),
      db().hackatimeProject.findMany({ where: { personId }, orderBy: { name: "asc" }, select: { name: true, projectId: true, totalSeconds: true, updatedAt: true } }),
      db().shopSave.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { itemId: true, createdAt: true, item: { select: { name: true } } },
      }),
      db().staffSetting.findUnique({ where: { personId }, select: { settings: true, updatedAt: true } }),
      db().toolbeltBlock.findMany({
        where: { makerId: personId },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, blocked: { select: { handle: true } } },
      }),
      db().ticket.findMany({
        where: { OR: [{ authorPersonId: personId }, ...(person.slackId ? [{ authorSlackId: person.slackId }] : [])] },
        orderBy: { createdAt: "asc" },
        select: {
          title: true,
          text: true,
          status: true,
          createdAt: true,
          messages: { orderBy: { createdAt: "asc" }, select: { authorKind: true, text: true, createdAt: true } },
        },
      }),
      // The tools equipped on the person's own projects, with the note they wrote. Another builder's note about using theirs is not.
      db().toolbeltUse.findMany({
        where: { project: { ownerId: personId } },
        orderBy: { createdAt: "asc" },
        select: { note: true, status: true, createdAt: true, decidedAt: true, project: { select: { title: true } }, tool: { select: { title: true } } },
      }),
      // Reports this person filed, without the staff member who decided them. Reports about them are their reporter's.
      db().report.findMany({
        where: { reporterId: personId },
        orderBy: { createdAt: "asc" },
        select: { targetType: true, targetId: true, reason: true, detail: true, anonymous: true, status: true, createdAt: true, resolvedAt: true },
      }),
      // Staff MCP tokens: what the MCP page lists, never the hash or who revoked one.
      db().mcpToken.findMany({
        where: { personId },
        orderBy: { createdAt: "asc" },
        select: { label: true, prefix: true, createdAt: true, expiresAt: true, lastUsedAt: true, revokedAt: true },
      }),
      db().airtableSubmission.findMany({ where: { personId }, orderBy: { sentAt: "asc" }, select: { projectId: true, minutes: true, sentAt: true } }),
    ]);

  // The Slack bot's data is keyed by the Slack id on the person row. A person with no Slack id gets the empty values.
  const slackBot = await botExportFor(person.slackId);
  const parts = {
    profile: {
      id: person.id,
      email: person.email,
      displayName: person.displayName,
      legalName: personal ? openLegalName(person.legalName) : null,
      handle: person.handle,
      bio: person.bio,
      birthday: personal ? birthdayOf(person) : null,
      ...(personal ? { mailingAddress: openShipTo(person.sealedAddress) } : {}),
      hackClubAuthId: person.hcaId,
      verificationStatus: person.verificationStatus,
      hackClubAuthSyncedAt: person.hcaSyncedAt,
      hackClubAuthHasMailingAddress: person.hcaHasAddress,
      slackId: person.slackId,
      joinedAt: person.createdAt,
      statsVisible: person.statsVisible,
      avatar: person.avatar,
    },
    projects,
    journal,
    hackatime: hackatime ? { linked: true, ...hackatime } : { linked: false },
    hours: hours.map((h) => ({ project: h.hackatimeName, day: h.day.toISOString().slice(0, 10), seconds: h.seconds, source: h.source })),
    hoursAtSubmit: shipHours.map((h) => ({ projectId: h.projectId, project: h.hackatimeName, day: h.day.toISOString().slice(0, 10), seconds: h.seconds })),
    ledger,
    orders: orders.map(({ shipTo, deliveryCode, ...order }) => ({ ...order, shippingAddress: shippingAddressNote(shipTo), deliveryLinkOrCode: deliveryCode ? DELIVERY_HELD : null })),
    customOrders: customOrders.map(({ shipTo, ...order }) => ({ ...order, shippingAddress: shippingAddressNote(shipTo) })),
    notifications,
    notificationPreferences: prefs,
    following: following.map((f) => ({ handle: f.followee.handle, since: f.createdAt })),
    followers: followers.map((f) => ({ handle: f.follower.handle, since: f.createdAt })),
    blocks: blocks.map((b) => ({ handle: b.blocked.handle, since: b.createdAt })),
    bookmarks,
    kudos,
    apiKeys: keys,
    mcpTokens,
    airtableSubmissions,
    reportsFiled,
    collaborations,
    collaboratorInvitations: collaboratorInvitations.map((invitation) => ({
      projectTitle: invitation.project.title,
      collaboratorHandle: invitation.person.handle,
      status: invitation.status,
      createdAt: invitation.createdAt,
    })),
    ideas,
    referrals,
    referralsReceived: referralsReceived.map((referral) => ({
      createdAt: referral.createdAt,
      qualifiedAt: referral.qualifiedAt,
      otherHandle: referral.referrer.handle,
    })),
    formSubmissions: formSubmissions.map((submission) => ({ ...exportedFormSubmission(submission), formName: submission.form.name })),
    pollVotes: pollVotes.map((vote) => ({
      pollId: vote.pollId,
      question: vote.poll.question,
      options: vote.poll.options,
      option: vote.option,
      votedAt: vote.votedAt,
    })),
    eventRsvps: eventRsvps.map((rsvp) => ({
      title: rsvp.event.title,
      startsAt: rsvp.event.startsAt,
      createdAt: rsvp.createdAt,
    })),
    projectComments: projectComments.map((comment) => ({
      projectId: comment.project.id,
      title: comment.project.title,
      body: comment.body,
      createdAt: comment.createdAt,
    })),
    ideaVotes: ideaVotes.map((vote) => ({
      ideaTitle: vote.idea.title,
      value: vote.value,
      votedAt: vote.votedAt,
    })),
    ideaApplications: ideaApplications.map((application) => ({
      ideaTitle: application.idea.title,
      message: application.message,
      status: application.status,
      createdAt: application.createdAt,
    })),
    guidelinesAcknowledged,
    requisitionUses,
    hackatimeProjects,
    shopSaves: shopSaves.map((save) => ({ itemId: save.itemId, itemName: save.item.name, createdAt: save.createdAt })),
    staffSettings: staffSetting,
    toolbeltBlocks: toolbeltBlocks.map((block) => ({ handle: block.blocked.handle, createdAt: block.createdAt })),
    toolbeltUses: toolbeltUses.map(({ project, tool, ...use }) => ({ projectTitle: project.title, toolTitle: tool.title, ...use })),
    supportTickets: supportTickets.map((ticket) => ({
      title: ticket.title,
      text: ticket.text,
      status: ticket.status,
      createdAt: ticket.createdAt,
      messages: ticket.messages.map((message) => ({ authorKind: message.authorKind, text: message.text, createdAt: message.createdAt })),
    })),
    slackBot,
  };
  const envelope = exportEnvelope(parts, now);
  // The export itself is a privacy-relevant download. Record it after the bundle has been built successfully, so a failed
  // build never produces an audit row claiming the person received their data. The two export routes also record their channel.
  await recordAudit(db(), {
    actorId: personId,
    action: "person.export_downloaded",
    targetType: "Person",
    targetId: personId,
    reason: "Builder downloaded their data export in Settings or the API.",
    after: { generatedAt: now.toISOString() },
  });
  return envelope;
}

export async function requestErasure(personId: string, now: Date = new Date()): Promise<{ ok: true; scheduledFor: Date } | { ok: false; message: string }> {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
    const person = await tx.person.findUnique({ where: { id: personId }, select: { id: true } });
    if (!person) return { ok: false, message: "Sign in to ask for your account to be deleted." } as const;
    const open = await tx.erasureRequest.findFirst({ where: { personId, status: "requested" }, select: { id: true } });
    if (!canRequestErasure(open ? ["requested"] : [])) {
      return { ok: false, message: "A deletion request is already waiting. You can cancel it first." } as const;
    }
    const scheduledFor = erasureScheduledFor(now);
    await tx.erasureRequest.create({ data: { personId, status: "requested", requestedAt: now, scheduledFor } });
    // Keys stop working as soon as the request is made, not when the deletion runs.
    const revoked = await tx.apiKey.updateMany({ where: { personId, revokedAt: null }, data: { revokedAt: now } });
    // Staff MCP tokens too (reviewer-dash/lib/mcp); they hold no power of their own, but stop them now as well.
    await tx.mcpToken.updateMany({ where: { personId, revokedAt: null }, data: { revokedAt: now, revokedById: personId } });
    await recordAudit(tx, {
      actorId: personId,
      action: "person.erasure_requested",
      targetType: "Person",
      targetId: personId,
      reason: "Builder asked for their account to be deleted in Settings.",
      after: { scheduledFor: scheduledFor.toISOString(), keysRevoked: revoked.count },
    });
    return { ok: true, scheduledFor } as const;
  });
}

export async function cancelErasure(personId: string, now: Date = new Date()): Promise<WriteResult> {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
    const open = await tx.erasureRequest.findFirst({ where: { personId, status: "requested" }, select: { id: true, status: true } });
    if (!open || !canCancelErasure(open.status)) return { ok: false, message: "There is no deletion request to cancel." } as const;
    await tx.erasureRequest.update({ where: { id: open.id }, data: { status: "cancelled" } });
    await recordAudit(tx, {
      actorId: personId,
      action: "person.erasure_cancelled",
      targetType: "Person",
      targetId: personId,
      reason: "Builder cancelled their deletion request in Settings.",
      after: { cancelledAt: now.toISOString() },
    });
    return { ok: true } as const;
  });
}

export async function erasureStatus(personId: string): Promise<{ requestedAt: Date; scheduledFor: Date } | null> {
  const row = await db().erasureRequest.findFirst({
    where: { personId, status: "requested" },
    orderBy: { requestedAt: "desc" },
    select: { requestedAt: true, scheduledFor: true },
  });
  return row;
}

export async function setStatsVisible(personId: string, on: boolean, now: Date = new Date()): Promise<WriteResult> {
  return db().$transaction(async (tx) => {
    const person = await tx.person.findUnique({ where: { id: personId }, select: { statsVisible: true, bannedAt: true } });
    if (!person || person.bannedAt) return { ok: false, message: "Sign in to change this setting." } as const;
    if (person.statsVisible === on) return { ok: true } as const;
    await tx.person.update({ where: { id: personId }, data: { statsVisible: on } });
    await recordAudit(tx, {
      actorId: personId,
      action: "person.stats_visibility",
      targetType: "Person",
      targetId: personId,
      reason: "Builder changed leaderboard visibility in Settings.",
      before: { statsVisible: person.statsVisible },
      after: { statsVisible: on, changedAt: now.toISOString() },
    });
    return { ok: true } as const;
  });
}
