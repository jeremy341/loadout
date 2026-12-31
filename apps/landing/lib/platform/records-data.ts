// Records domain for the reviewer site: review payouts, guidelines acknowledgement, self-review exceptions, the ships snapshot and
// age exceptions. The pure rules come first and need no database (records-data.test.ts). The Prisma functions below them are thin:
// each write runs in one transaction with its AuditEvent (lib/platform/audit.ts). Erasure requests are self-service only and live in
// privacy-data.ts (requestErasure revokes API keys) and privacy-erasure.ts.
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";
import { addOre, oreOf, payoutTenths } from "./staff-pay";
import { USD_PER_TEN_ORE } from "./review";
import { checkException } from "../reviewer/desk/records-age";
import { normaliseHandle } from "../reviewer/desk/records-erasure";

// ---- Pure rules ----

export const SHIP_COUNT_KEY_MAX = 40;
export const SHIP_COUNT_KEYS_MAX = 50;
export const ACK_VERSION_MAX = 40;

export type Check = { ok: true } | { ok: false; reason: string };

// Sample data falls back in only when the table is empty AND the server runs in development. Production shows the real list,
// even when it is empty.
export function sampleFallbackAllowed(input: { nodeEnv: string | undefined; rowCount: number }): boolean {
  return input.nodeEnv === "development" && input.rowCount === 0;
}

// Ore are whole and positive. Cents come from the total, converted once: 4.35 USD per ten Ore (lib/platform/review.ts).
export function payoutCents(ore: number): number {
  return Math.round(ore * USD_PER_TEN_ORE * 10);
}

export function checkPayoutAmount(ore: unknown): Check {
  if (typeof ore !== "number" || !(ore > 0) || !Number.isSafeInteger(Math.round(ore * 10)) || Math.abs(ore * 10 - Math.round(ore * 10)) >= 1e-9) return { ok: false, reason: "Enter Ore above zero, with at most one decimal." };
  return { ok: true };
}

export function checkPayoutKind(kind: unknown): Check {
  const text = typeof kind === "string" ? kind.trim() : "";
  if (!text) return { ok: false, reason: "Name what the payout is for." };
  if (text.length > 80) return { ok: false, reason: "Keep the payout name under 80 characters." };
  return { ok: true };
}

export type PayoutRowLike = { reviewerId: string; status: string; amountOre: number };
export type ReviewerPayoutTotal = { paidOre: number; pendingOre: number; paidUsdCents: number; pendingUsdCents: number };

// Sums Ore per reviewer and status first, then converts to cents once. Cancelled rows count for nothing.
export function reviewerPayoutTotals(rows: readonly PayoutRowLike[]): Map<string, ReviewerPayoutTotal> {
  const totals = new Map<string, { paid: number; pending: number }>();
  for (const row of rows) {
    if (row.status !== "paid" && row.status !== "pending") continue;
    const have = totals.get(row.reviewerId) ?? { paid: 0, pending: 0 };
    if (row.status === "paid") have.paid = addOre(have.paid, row.amountOre);
    else have.pending = addOre(have.pending, row.amountOre);
    totals.set(row.reviewerId, have);
  }
  return new Map(
    [...totals.entries()].map(([id, sum]) => [
      id,
      { paidOre: sum.paid, pendingOre: sum.pending, paidUsdCents: payoutCents(sum.paid), pendingUsdCents: payoutCents(sum.pending) },
    ]),
  );
}

export function checkGuidelinesVersion(version: unknown): Check {
  const text = typeof version === "string" ? version.trim() : "";
  if (!text || text.length > ACK_VERSION_MAX) return { ok: false, reason: "Name the guidelines version." };
  return { ok: true };
}

// Whether the reviewer has read this version. Each version is acknowledged on its own.
export function hasAcknowledged(acknowledged: readonly string[], version: string): boolean {
  return acknowledged.includes(version);
}

// The guard compares a number (lib/guidelines.ts), the table keeps the version as text. The highest numeric version acknowledged is what
// counts, so a reviewer who acknowledged version 2 is fine for a required version 1. Text that is not a whole number is ignored.
export function highestGuidelinesVersion(versions: readonly string[]): number | null {
  let highest: number | null = null;
  for (const text of versions) {
    const value = Number(text.trim());
    if (!Number.isSafeInteger(value) || value < 0) continue;
    if (highest === null || value > highest) highest = value;
  }
  return highest;
}

// Per reviewer: how many payouts are paid and how many are pending, and their Ore. Cancelled rows count for nothing. Counts are the
// reviewer's payouts (one payout is one counted review when the desk logs it that way).
export function payoutCountsByReviewer(rows: readonly { reviewerId: string; status: string; amountOre: number }[]): Map<string, { paid: number; pending: number; paidOre: number; pendingOre: number }> {
  const out = new Map<string, { paid: number; pending: number; paidOre: number; pendingOre: number }>();
  for (const row of rows) {
    if (row.status !== "paid" && row.status !== "pending") continue;
    const have = out.get(row.reviewerId) ?? { paid: 0, pending: 0, paidOre: 0, pendingOre: 0 };
    if (row.status === "paid") {
      have.paid += 1;
      have.paidOre = addOre(have.paidOre, row.amountOre);
    } else {
      have.pending += 1;
      have.pendingOre = addOre(have.pendingOre, row.amountOre);
    }
    out.set(row.reviewerId, have);
  }
  return out;
}

// A self-review exception is time-limited: the end time is required, must be in the future, and the reason uses the staff rule.
export function checkSelfReviewGrant(draft: { reason: unknown; expiresAt: Date | null }, now: Date): Check {
  const reason = checkReason(draft.reason);
  if (!reason.ok) return { ok: false, reason: reason.message };
  if (!draft.expiresAt || Number.isNaN(draft.expiresAt.getTime())) {
    return { ok: false, reason: "Set an end time. A self-review exception cannot be open-ended." };
  }
  if (draft.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "The end time must be in the future." };
  return { ok: true };
}

export function isSelfReviewActive(row: { expiresAt: Date }, now: Date): boolean {
  return row.expiresAt.getTime() > now.getTime();
}

// Ships snapshot: a flat object of counts by name, each a non-negative whole number.
export function validShipCounts(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length === 0 || entries.length > SHIP_COUNT_KEYS_MAX) return null;
  const out: Record<string, number> = {};
  for (const [key, value] of entries) {
    if (!key || key.length > SHIP_COUNT_KEY_MAX) return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return null;
    out[key] = value;
  }
  return out;
}

export type AgeExceptionRowLike = { id: string; reason: string; projectId?: string | null; person: { handle: string | null } };
// The page shape keeps `ship`: the project the exception is for, or empty when it is not for one project.
export function ageExceptionFromRow(row: AgeExceptionRowLike): { id: string; handle: string; ship: string; justification: string } {
  return { id: row.id, handle: row.person.handle ?? "", ship: row.projectId ?? "", justification: row.reason };
}

export function checkAgeExceptionDraft(handle: string, justification: string, existing: readonly { handle: string }[]): Check {
  const result = checkException({ handle, justification }, existing);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

// ---- Database ----

export type ReviewPayoutRow = {
  id: string;
  reviewerId: string;
  projectId: string | null;
  kind: string;
  amountOre: number;
  status: string;
  createdAt: Date;
  paidAt: Date | null;
};

export async function createReviewPayout(
  input: { reviewerId: string; projectId: string | null; kind: string; amountOre: number },
  actorId: string,
): Promise<ReviewPayoutRow> {
  const amount = checkPayoutAmount(input.amountOre);
  if (!amount.ok) throw new Error(amount.reason);
  const kind = checkPayoutKind(input.kind);
  if (!kind.ok) throw new Error(kind.reason);
  const name = input.kind.trim();
  return db().$transaction(async (tx) => {
    const row = await tx.reviewPayout.create({
      data: { reviewerId: input.reviewerId, projectId: input.projectId, kind: name, amountOre: Math.floor(input.amountOre), amountTenths: Math.round(input.amountOre * 10) },
    });
    await recordAudit(tx, {
      actorId,
      action: "review_payout.create",
      targetType: "review_payout",
      targetId: row.id,
      reason: "Staff logged a reviewer payout on the Pay page.",
      after: { reviewerId: row.reviewerId, kind: row.kind, amountOre: oreOf(payoutTenths(row)) },
    });
    return inOre(row);
  });
}

// The rows as the pages read them: amountOre carries the part Ore.
const inOre = <Row extends { amountOre: number; amountTenths: number | null }>(row: Row): Row => ({ ...row, amountOre: oreOf(payoutTenths(row)) });

export async function markReviewPayoutPaid(id: string, actorId: string, now: Date = new Date()): Promise<ReviewPayoutRow> {
  return db().$transaction(async (tx) => {
    const row = await tx.reviewPayout.findUnique({ where: { id } });
    if (!row) throw new Error("That payout does not exist.");
    if (row.status !== "pending") throw new Error("Only a pending payout can be marked paid.");
    const changed = await tx.reviewPayout.updateMany({ where: { id, status: "pending" }, data: { status: "paid", paidAt: now } });
    if (changed.count !== 1) throw new Error("Only a pending payout can be marked paid.");
    const updated = inOre({ ...row, status: "paid", paidAt: now });
    await recordAudit(tx, {
      actorId,
      action: "review_payout.mark_paid",
      targetType: "review_payout",
      targetId: id,
      reason: "Staff marked a reviewer payout as paid.",
      before: { status: row.status },
      after: { status: "paid", paidAt: now.toISOString() },
    });
    return updated;
  });
}

export async function listReviewPayouts(limit = 200): Promise<ReviewPayoutRow[]> {
  return (await db().reviewPayout.findMany({ orderBy: { createdAt: "desc" }, take: limit })).map(inOre);
}

export async function reviewerPayoutTotalsFromDb(): Promise<Map<string, ReviewerPayoutTotal>> {
  const groups = await db().reviewPayout.groupBy({
    by: ["reviewerId", "status"],
    where: { status: { in: ["paid", "pending"] } },
    _sum: { amountTenths: true },
  });
  return reviewerPayoutTotals(groups.map((group) => ({ reviewerId: group.reviewerId, status: group.status, amountOre: oreOf(group._sum.amountTenths ?? 0) })));
}

export async function acknowledgeGuidelines(personId: string, version: string, now: Date = new Date()): Promise<void> {
  const check = checkGuidelinesVersion(version);
  if (!check.ok) throw new Error(check.reason);
  const v = version.trim();
  await db().$transaction(async (tx) => {
    // A second press, even one racing the first, writes nothing and records no second audit event.
    const { count } = await tx.guidelinesAck.createMany({ data: [{ personId, version: v, ackedAt: now }], skipDuplicates: true });
    if (count === 0) return;
    await recordAudit(tx, {
      actorId: personId,
      action: "guidelines.acknowledge",
      targetType: "person",
      targetId: personId,
      reason: "Reviewer read and acknowledged the guidelines.",
      after: { version: v },
    });
  });
}

export async function guidelinesAcknowledged(personId: string): Promise<string[]> {
  const rows = await db().guidelinesAck.findMany({ where: { personId }, select: { version: true } });
  return rows.map((row) => row.version);
}

export async function grantSelfReviewException(
  input: { personId: string; projectId: string | null; reason: string; expiresAt: Date | null },
  grantedById: string,
  now: Date = new Date(),
): Promise<{ id: string }> {
  const check = checkSelfReviewGrant({ reason: input.reason, expiresAt: input.expiresAt }, now);
  if (!check.ok) throw new Error(check.reason);
  const expiresAt = input.expiresAt as Date;
  const reason = input.reason.trim();
  return db().$transaction(async (tx) => {
    const row = await tx.selfReviewException.create({
      data: { personId: input.personId, projectId: input.projectId, grantedById, reason, expiresAt },
    });
    await recordAudit(tx, {
      actorId: grantedById,
      action: "self_review.grant",
      targetType: "person",
      targetId: input.personId,
      reason,
      after: { projectId: input.projectId, expiresAt: expiresAt.toISOString() },
    });
    return { id: row.id };
  });
}

export async function activeSelfReviewExceptions(personId: string, now: Date = new Date()) {
  return db().selfReviewException.findMany({ where: { personId, expiresAt: { gt: now } }, orderBy: { expiresAt: "asc" } });
}

export async function recordShipsSnapshot(counts: unknown, now: Date = new Date()): Promise<{ id: string }> {
  const valid = validShipCounts(counts);
  if (!valid) throw new Error("The ships counts must be a flat object of whole numbers.");
  return db().$transaction(async (tx) => {
    const row = await tx.shipsSnapshot.create({ data: { takenAt: now, counts: valid } });
    await recordAudit(tx, {
      actorId: "system",
      action: "ships_snapshot.record",
      targetType: "ships_snapshot",
      targetId: row.id,
      reason: "A ships snapshot was recorded with its counts.",
      after: valid,
    });
    return { id: row.id };
  });
}

export async function latestShipsSnapshot() {
  return db().shipsSnapshot.findFirst({ orderBy: { takenAt: "desc" } });
}

// An age exception is for one builder, and optionally for one of their projects (the page's "ship"). The project must exist.
// `project` is the ship number staff see on the desk ("#100003" or "100003"); a database id is read as well.
export async function grantAgeException(
  handle: string,
  justification: string,
  grantedById: string,
  project: string | null = null,
): Promise<{ id: string }> {
  const key = normaliseHandle(handle);
  const text = justification.trim();
  return db().$transaction(async (tx) => {
    const person = await tx.person.findUnique({ where: { handle: key }, select: { id: true } });
    if (!person) throw new Error("No builder has that handle.");
    const check = checkAgeExceptionDraft(key, text, []);
    if (!check.ok) throw new Error(check.reason);
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${person.id} FOR UPDATE`;
    const existing = await tx.ageException.findFirst({ where: { personId: person.id }, select: { id: true } });
    if (existing) throw new Error("This handle already has an exception.");
    let projectId: string | null = null;
    if (project) {
      const number = /^#?(\d{1,9})$/.exec(project);
      const found = await tx.project.findUnique({ where: number ? { seq: Number(number[1]) } : { id: project }, select: { id: true, ownerId: true } });
      if (!found) throw new Error("That project does not exist.");
      if (found.ownerId !== person.id) throw new Error("That project belongs to someone else.");
      projectId = found.id;
    }
    const row = await tx.ageException.create({ data: { personId: person.id, grantedById, reason: text, projectId } });
    await recordAudit(tx, {
      actorId: grantedById,
      action: "age_exception.grant",
      targetType: "person",
      targetId: person.id,
      reason: text,
      after: { handle: key, projectId },
    });
    return { id: row.id };
  });
}

// Taking one back is a delete: the grant and the removal both stay in the audit history, and it can be added again.
export async function removeAgeException(id: string, removedById: string): Promise<boolean> {
  return db().$transaction(async (tx) => {
    const row = await tx.ageException.findUnique({ where: { id } });
    if (!row) return false;
    await tx.ageException.delete({ where: { id } });
    await recordAudit(tx, { actorId: removedById, action: "age_exception.remove", targetType: "person", targetId: row.personId, reason: "An owner removed an age exception.", before: { reason: row.reason, projectId: row.projectId } });
    return true;
  });
}

// The exception that covers this ship: one for the builder as a whole, or one for this project.
export async function ageExceptionReason(personId: string, projectId: string): Promise<string | null> {
  const row = await db().ageException.findFirst({ where: { personId, OR: [{ projectId: null }, { projectId }] }, select: { reason: true } });
  return row?.reason ?? null;
}

export async function listAgeExceptions(): Promise<{ id: string; handle: string; ship: string; justification: string }[]> {
  // AgeException has a personId but no relation to Person, so the handles are read in one second query.
  const rows = await db().ageException.findMany({ orderBy: { createdAt: "asc" } });
  const people = await db().person.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.personId))] } },
    select: { id: true, handle: true },
  });
  const handles = new Map(people.map((person) => [person.id, person.handle]));
  const projects = await db().project.findMany({
    where: { id: { in: rows.flatMap((row) => (row.projectId ? [row.projectId] : [])) } },
    select: { id: true, seq: true },
  });
  const numbers = new Map(projects.map((project) => [project.id, `#${project.seq}`]));
  return rows.map((row) =>
    ageExceptionFromRow({ id: row.id, reason: row.reason, projectId: row.projectId ? (numbers.get(row.projectId) ?? row.projectId) : null, person: { handle: handles.get(row.personId) ?? null } }),
  );
}
