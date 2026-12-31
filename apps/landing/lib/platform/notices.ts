// What LOADOUT tells people, and where: the in-app list (notifications-data.ts notify) and a Slack DM queued for Hannes
// (bot/outbox-data.ts enqueueNotificationDm). Pixl's dashboard sends the same events through its Pixorpheus bot.
//
// Every function here runs after the change it reports has committed, and none of them ever throws: a notice that could not be
// written never fails a review, an order or a ban. Every kind is sent automatically, and
// MANDATORY_KINDS (notifications.ts) also reach a banned person. A dedupe key keeps a retried call from queueing the same DM twice.
//
// API:
//   tell(personId, kind, notice, key)         one person, both channels
//   tellMany(personIds, kind, notice, key)    the same notice to several people, each once
//   one function per event, below: projectBanned, projectRejected, projectRestored, projectSentBack, projectUnshipped, hoursCorrected, firstPassPassed, reviewerPaid, accountBanned,
//   payoutRemoved, deadlineExtended, banLifted, warned, reportReviewed, formDecided, formKept, teamAccessChanged, guidelinesSkipped, orderUpdate, fulfilmentPaid,
//   customOrderDm, fulfilmentCancelled
import { enqueueNotificationDm } from "./bot/outbox-data";
import { db } from "./db";
import { BODY_MAX, clipText, type NotificationKind, TITLE_MAX } from "./notifications";
import { notify } from "./notifications-data";
import { type OrderEvent, shopOrderNotice } from "./order-notices";
import { PAYOUT_REMOVED_ACTION } from "./payout-removal";
import { UNFULFILLED_STATUS } from "./shop-rules";
import { builderLabel, handlesById } from "./builder-label";
import { formatOre } from "./ledger";
import { oreOf, payoutTenths } from "./staff-pay";

export type Notice = { title: string; body?: string; href?: string | null };

const NAME_MAX = 60;
const name = (text: string): string => clipText(text, NAME_MAX);
const projectHref = (projectId: string): string => `/dashboard/projects/${projectId}`;
const CONTACT = "If you think this is a mistake, contact the LOADOUT team.";

function failed(kind: string): void {
  console.warn("notice.failed", kind);
}

export async function tell(personId: string, kind: NotificationKind, notice: Notice, key: string): Promise<void> {
  try {
    const draft = { title: clipText(notice.title, TITLE_MAX), body: clipText(notice.body ?? "", BODY_MAX), href: notice.href ?? null };
    const parts = await Promise.allSettled([notify(personId, kind, draft), enqueueNotificationDm(personId, { kind, ...draft, dedupeKey: key })]);
    if (parts.some((part) => part.status === "rejected" || !part.value.ok)) failed(kind);
  } catch {
    failed(kind);
  }
}

export async function tellMany(personIds: readonly string[], kind: NotificationKind, notice: Notice, key: string): Promise<void> {
  for (const personId of new Set(personIds)) await tell(personId, kind, notice, key);
}

// Reads that feed a notice must not throw either.
async function safely(kind: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch {
    failed(kind);
  }
}

export async function collaboratorIdsOf(projectId: string): Promise<string[]> {
  const rows = await db().projectCollaborator.findMany({ where: { projectId, status: "accepted" }, select: { personId: true } });
  return rows.map((row) => row.personId);
}

// ---- Projects ----

export function projectBanned(project: { id: string; title: string; ownerId: string }, reason: string, at: Date): Promise<void> {
  return safely("moderation", async () => {
    const collaborators = await collaboratorIdsOf(project.id);
    const notice = (lead: string): Notice => ({
      title: `${name(project.title)} was banned`,
      body: `${lead} was permanently banned and can no longer be shipped to LOADOUT.\nReason: ${reason}\n${CONTACT}`,
      href: projectHref(project.id),
    });
    const key = `project-ban:${project.id}:${at.getTime()}`;
    await tell(project.ownerId, "moderation", notice(`Your project "${name(project.title)}"`), key);
    await tellMany(collaborators.filter((id) => id !== project.ownerId), "moderation", notice(`A project you work on, "${name(project.title)}",`), key);
  });
}

export function projectUnshipped(project: { id: string; title: string; ownerId: string }, reason: string, at: Date): Promise<void> {
  return safely("project-update", async () => {
    const people = [project.ownerId, ...(await collaboratorIdsOf(project.id))];
    await tellMany(people, "project-update", {
      title: `${name(project.title)} was sent back to draft`,
      body: `Edit it and ship it again when it is ready.\nReason: ${reason}`,
      href: projectHref(project.id),
    }, `unship:${project.id}:${at.getTime()}`);
  });
}

export function projectRejected(project: { id: string; title: string; ownerId: string }, reason: string, at: Date): Promise<void> {
  return safely("moderation", async () => {
    const people = [project.ownerId, ...(await collaboratorIdsOf(project.id))];
    await tellMany(people, "moderation", {
      title: `${name(project.title)} was rejected`,
      body: `It is hidden from public pages and the review queue. You can fix it and ship it again.\nReason: ${reason}\n${CONTACT}`,
      href: projectHref(project.id),
    }, `project-reject:${project.id}:${at.getTime()}`);
  });
}

export function projectRestored(project: { id: string; title: string; ownerId: string }, at: Date): Promise<void> {
  return safely("moderation", async () => {
    const people = [project.ownerId, ...(await collaboratorIdsOf(project.id))];
    await tellMany(people, "moderation", {
      title: `${name(project.title)} was restored`,
      body: "It is visible again. Sorry for the mix-up.",
      href: projectHref(project.id),
    }, `project-restore:${project.id}:${at.getTime()}`);
  });
}

// Each person hears what was taken back from them. people without an amount (no Ore held) hear the move only.
export function projectSentBack(project: { id: string; title: string; ownerId: string }, reason: string, takenOre: Record<string, number>, at: Date): Promise<void> {
  return safely("project-update", async () => {
    const people = [project.ownerId, ...(await collaboratorIdsOf(project.id)), ...Object.keys(takenOre)];
    for (const personId of new Set(people)) {
      const ore = takenOre[personId] ?? 0;
      await tell(personId, "project-update", {
        title: `${name(project.title)} is back in review`,
        body: `The review team is taking another look.${ore > 0 ? ` The ${ore} Ore it earned you were taken back until the new verdict.` : ""}\nReason: ${reason}`,
        href: projectHref(project.id),
      }, `revert:${project.id}:${at.getTime()}`);
    }
  });
}

export function hoursCorrected(
  project: { id: string; title: string; ownerId: string },
  change: { recipientId: string; fromHours: string; toHours: string; reason: string },
  at: Date,
): Promise<void> {
  return safely("project-update", () =>
    tellMany([project.ownerId, change.recipientId], "project-update", {
      title: `Approved hours corrected on ${name(project.title)}`,
      body: `One person's hours went from ${change.fromHours} to ${change.toHours}. Any Ore was adjusted to match.\nReason: ${change.reason}\n${CONTACT}`,
      href: projectHref(project.id),
    }, `hours:${project.id}:${change.recipientId}:${at.getTime()}`),
  );
}

// Pixl posts the first pass publicly with the feedback. LOADOUT sends the builder the fact only: the first-pass note stays on the desk.
export function firstPassPassed(project: { id: string; title: string; ownerId: string }, at: Date): Promise<void> {
  return safely("project-update", async () => {
    const people = [project.ownerId, ...(await collaboratorIdsOf(project.id))];
    await tellMany(people, "project-update", {
      title: `${name(project.title)} passed the first review`,
      body: "A second check comes before it is approved. Nothing to do for now.",
      href: projectHref(project.id),
    }, `first-pass:${project.id}:${at.getTime()}`);
  });
}

// ---- Staff pay ----

// Reads the pay rows the verdict's own transaction wrote or settled, so each message states exactly what happened: paid rows
// went onto a balance (the first reviewer's too), and a first-pass approval waits for the final verdict.
export function reviewerPaid(reviewerId: string, project: { id: string; title: string }, since: Date): Promise<void> {
  return safely("staff-pay", async () => {
    const rows = await db().reviewPayout.findMany({
      where: { projectId: project.id, OR: [{ paidAt: { gte: since } }, { reviewerId, status: "pending", createdAt: { gte: since } }] },
      select: { id: true, reviewerId: true, amountOre: true, amountTenths: true, status: true },
    });
    for (const row of rows) {
      const ore = oreOf(payoutTenths(row));
      if (ore <= 0) continue;
      const paid = row.status === "paid";
      await tell(row.reviewerId, "staff-pay", {
        title: `${formatOre(ore)} for reviewing ${name(project.title)}`,
        body: paid ? "It is on your Ore balance. Thanks for keeping the queue moving." : "It reaches your balance at the final verdict. Thanks for keeping the queue moving.",
      }, `review-pay:${row.id}${paid ? ":paid" : ""}`);
    }
  });
}

export function fulfilmentPaid(fulfillerId: string, orderNumber: string, ore: number): Promise<void> {
  return safely("staff-pay", async () => {
    // An order whose shipment was undone pays again, so each round has its own key.
    const undone = await db().orderStatusEvent.count({ where: { status: UNFULFILLED_STATUS, order: { number: orderNumber } } });
    await tell(fulfillerId, "staff-pay", {
      title: `${formatOre(ore)} for shipping order ${orderNumber}`,
      body: "Thanks for keeping orders moving.",
    }, `fulfilment-pay:${orderNumber}:${fulfillerId}${undone ? `:undone-${undone}` : ""}`);
  });
}

// Every removal writes one audit row (payout-removal.ts), so the reviewer and the amount are read from what was recorded.
export function payoutRemoved(project: { id: string } | { seq: number }, since: Date): Promise<void> {
  return safely("staff-pay", async () => {
    const ship = await db().project.findUnique({ where: project, select: { id: true, title: true } });
    if (!ship) return;
    const rows = await db().auditEvent.findMany({
      where: { action: PAYOUT_REMOVED_ACTION, targetType: "project", targetId: ship.id, createdAt: { gte: since } },
      select: { id: true, after: true },
    });
    for (const row of rows) {
      const after = row.after as { reviewerId?: unknown; amountOre?: unknown } | null;
      if (typeof after?.reviewerId !== "string" || typeof after.amountOre !== "number") continue;
      await tell(after.reviewerId, "staff-pay", {
        title: `Your review pay for ${name(ship.title)} was removed`,
        body: `The ${after.amountOre} Ore for your first-pass review was taken back before it was paid. Ask the team if you want to know why.`,
      }, `payout-removed:${row.id}`);
    }
  });
}

export function deadlineExtended(projectSeq: number): Promise<void> {
  return safely("project-update", async () => {
    const ship = await db().project.findUnique({ where: { seq: projectSeq }, select: { id: true, title: true, ownerId: true, deadlineExtendedUntil: true } });
    if (!ship?.deadlineExtendedUntil) return;
    const until = ship.deadlineExtendedUntil;
    await tellMany([ship.ownerId, ...(await collaboratorIdsOf(ship.id))], "project-update", {
      title: `More time to ship ${name(ship.title)}`,
      body: `You can ship it until ${until.toISOString().slice(0, 16).replace("T", " ")} UTC.`,
      href: projectHref(ship.id),
    }, `extension:${ship.id}:${until.getTime()}`);
  });
}

// ---- Moderation ----

export function accountBanned(personId: string, reason: string, expiresAt: Date | null, banId: string): Promise<void> {
  const until = expiresAt ? `You are banned from LOADOUT until ${expiresAt.toUTCString()}.` : "You are permanently banned from LOADOUT.";
  return tell(personId, "moderation", { title: "You were banned from LOADOUT", body: `${until}\nReason: ${reason}\n${CONTACT}` }, `ban:${banId}`);
}

export function banLifted(personId: string, at: Date): Promise<void> {
  return tell(personId, "moderation", {
    title: "Your ban was lifted",
    body: "You are welcome back on LOADOUT. Please keep the community rules in mind.",
  }, `unban:${personId}:${at.getTime()}`);
}

export function warned(personId: string, message: string, warningId: string): Promise<void> {
  return tell(personId, "moderation", { title: "Moderation warning", body: `${message}\n${CONTACT}` }, `warn:${warningId}`);
}

export function reportReviewed(reporterId: string, reportId: string, dismissed: boolean): Promise<void> {
  return tell(reporterId, "team-decision", {
    title: "Your report was reviewed",
    body: dismissed ? "It was closed: no action was needed this time. Thanks for helping." : "It was reviewed and acted on. Thanks for helping.",
  }, `report:${reportId}`);
}

// ---- Forms ----

async function formOf(submissionId: string): Promise<{ personId: string; form: string } | null> {
  const row = await db().formSubmission.findUnique({ where: { id: submissionId }, select: { personId: true, form: { select: { name: true } } } });
  return row?.personId ? { personId: row.personId, form: name(row.form.name) } : null;
}

export function formDecided(submissionId: string, decision: "accepted" | "rejected", note: string): Promise<void> {
  return safely("team-decision", async () => {
    const found = await formOf(submissionId);
    if (!found) return;
    const verb = decision === "accepted" ? "accepted" : "not accepted";
    await tell(found.personId, "team-decision", { title: `Your "${found.form}" submission was ${verb}`, body: note }, `form:${submissionId}:${decision}`);
  });
}

export function formKept(submissionId: string, note: string): Promise<void> {
  return safely("team-decision", async () => {
    const found = await formOf(submissionId);
    if (!found) return;
    await tell(found.personId, "team-decision", {
      title: `Your "${found.form}" submission passed the first look`,
      body: ["There is a second round before a final decision.", note].filter(Boolean).join("\n"),
    }, `form-kept:${submissionId}`);
  });
}

// ---- Team ----

export function teamAccessChanged(personId: string, change: { added: readonly string[]; removed: readonly string[]; reason: string }, key: string): Promise<void> {
  if (change.added.length === 0 && change.removed.length === 0) return Promise.resolve();
  const lines = [
    change.added.length ? `Added: ${change.added.join(", ")}` : "",
    change.removed.length ? `Removed: ${change.removed.join(", ")}` : "",
    `Reason: ${change.reason}`,
  ].filter(Boolean);
  return tell(personId, "team-access", { title: "Your LOADOUT team access changed", body: lines.join("\n") }, `team:${key}`);
}

// Owners are the accounts named in LOADOUT_OWNER_EMAILS. One notice per reviewer and day.
export function guidelinesSkipped(reviewer: { personId: string }, ownerEmailList: readonly string[], at: Date): Promise<void> {
  return safely("team-access", async () => {
    if (ownerEmailList.length === 0) return;
    const owners = await db().person.findMany({
      where: { email: { in: [...ownerEmailList], mode: "insensitive" }, id: { not: reviewer.personId } },
      select: { id: true },
    });
    // Sent to Slack too, so the reviewer is named by handle (builder-label.ts).
    const handle = (await handlesById([reviewer.personId])).get(reviewer.personId);
    await tellMany(owners.map((owner) => owner.id), "team-access", {
      title: `${name(builderLabel(handle, reviewer.personId))} skipped the reviewer guidelines`,
      body: "They went into the review queue without reading them through.",
    }, `guidelines-skip:${reviewer.personId}:${at.toISOString().slice(0, 10)}`);
  });
}

// ---- Orders ----

export type { OrderEvent };

// Only the buyer is told. tell() leaves out a banned buyer, and never throws.
export function orderUpdate(orderId: string, event: OrderEvent, replacement?: string): Promise<void> {
  return safely("order-update", async () => {
    const order = await db().shopOrder.findUnique({
      where: { id: orderId },
      select: { number: true, personId: true, totalOre: true, trackingNumber: true, carrier: true, events: { where: { status: UNFULFILLED_STATUS }, select: { id: true } } },
    });
    if (!order) return;
    const { notice, key } = shopOrderNotice(orderId, { ...order, undone: order.events.length, replacement }, event);
    await tell(order.personId, "order-update", notice, key);
  });
}

// Staff cancelled an order a fulfiller holds or has bought. Only the order number: nothing about the buyer.
export function fulfilmentCancelled(fulfillerIds: readonly string[], orderNumber: string, bought: boolean): Promise<void> {
  return tellMany(fulfillerIds, "order-update", {
    title: `Order ${orderNumber} was cancelled`,
    body: bought ? "It is already bought: cancel the supplier order or keep the item. Do not send it." : "Stop sourcing it. Do not buy it.",
  }, `fulfilment-cancel:${orderNumber}`);
}

// A Custom Order move made by staff. notifyBuilder in custom-orders-data.ts writes the in-app row; this adds the DM.
export async function customOrderDm(personId: string, orderId: string, title: string, body: string): Promise<void> {
  try {
    await enqueueNotificationDm(personId, { kind: "order-update", title, body, href: `/dashboard/custom-orders/${orderId}` });
  } catch {
    failed("order-update");
  }
}
