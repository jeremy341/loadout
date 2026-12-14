// The ledger side of a ship's hour credit, shared by the review desk (review-actions.ts) and moderation (moderation-data.ts).
// Every function takes the caller's transaction.
//   lockPeople(tx, ids)                          Person rows FOR UPDATE, one at a time, in id order
//   creditHolders(tx, projectId)                 everyone with hour-credit rows (pending or confirmed) on the ship
//   lockShipCredit(tx, projectId, ids)           lockPeople for ids, the ship's owner, its journal authors and its credit holders
//   heldByPerson(tx, projectId, ids)             confirmed hour credit each person holds for the ship
//   releasePendingFor(tx, ship, ids, why, now)   reverses each person's pending hour credit with a new row (holdBanned: a banned person's is held)
//   bannedAmong(tx, ids)                         the ids whose Person is banned now (their Ore is frozen)
import type { Prisma } from "../generated/prisma/client";
import { checkLedgerEntry } from "./ledger";

type Tx = Prisma.TransactionClient;

// The ledger kinds that carry hour credit for a ship: the approval itself and every correction, release or clawback of it.
export const HOUR_CREDIT_KINDS = ["approved_hours", "adjustment"] as const;

// A ledger row for a person locks their Person row through the foreign key, and a balance read must not interleave with a spend.
// So every transaction that writes or reads hour credit for several people locks all of their Person rows first, in id order.
// Shop orders (placing, cancelling, and shipping or granting, which pays the fulfiller) and Custom Order spends lock their one
// Person row before any order row (orders-data.ts, custom-orders-data.ts), so a credit path holding one teammate while it waits
// for the next cannot close a cycle through an order lock. Returns the ids in the order they were locked.
export async function lockPeople(tx: Tx, ids: Iterable<string>): Promise<string[]> {
  const sorted = [...new Set(ids)].filter(Boolean).sort();
  for (const id of sorted) await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${id} FOR UPDATE`;
  return sorted;
}

export async function creditHolders(tx: Tx, projectId: string): Promise<string[]> {
  const rows = await tx.ledgerEntry.findMany({ where: { projectId, kind: { in: [...HOUR_CREDIT_KINDS] } }, distinct: ["personId"], select: { personId: true } });
  return (rows ?? []).map((row) => row.personId);
}

// Everyone whose hour credit for a ship a transaction may move: the given ids, the owner, every journal author (a removed
// teammate is still paid) and everyone holding hour credit. The holders are read again once the locks are held: a verdict that
// committed while this transaction waited may have written rows for someone not read before. Anyone new is locked too, so the
// caller's release or clawback reaches them. Returns every id locked.
export async function lockShipCredit(tx: Tx, projectId: string, ids: Iterable<string>): Promise<string[]> {
  const locked = new Set<string>();
  let wanted = new Set<string>(ids);
  for (let round = 0; round < 5; round += 1) {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
    const authors = await tx.journalEntry.findMany({ where: { projectId }, distinct: ["authorId"], select: { authorId: true } });
    for (const id of [project?.ownerId ?? "", ...authors.map((row) => row.authorId), ...(await creditHolders(tx, projectId))]) if (id) wanted.add(id);
    const fresh = [...wanted].filter((id) => !locked.has(id));
    if (fresh.length === 0) break;
    for (const id of await lockPeople(tx, fresh)) locked.add(id);
    wanted = new Set(locked);
  }
  return [...locked].sort();
}

export async function heldByPerson(tx: Tx, projectId: string, ids: readonly string[]): Promise<Map<string, number>> {
  const held = new Map<string, number>();
  for (const personId of ids) {
    const sum = await tx.ledgerEntry.aggregate({ where: { projectId, personId, status: "confirmed", kind: { in: [...HOUR_CREDIT_KINDS] } }, _sum: { amountOre: true } });
    held.set(personId, sum._sum.amountOre ?? 0);
  }
  return held;
}

// A ban freezes a person's Ore (owner decision, 14 Dec 2026; plans/02-economy-and-rewards.md section 12.1): while they are
// banned, nothing confirms, reverses or claws back their hour credit, and lifting the ban unfreezes it. Callers read this under the Person locks they already
// hold, so a ban (which updates the Person row) cannot land between this read and their ledger writes.
export async function bannedAmong(tx: Tx, ids: Iterable<string>): Promise<string[]> {
  const wanted = [...new Set(ids)].filter(Boolean);
  if (wanted.length === 0) return [];
  const rows = await tx.person.findMany({ where: { id: { in: wanted }, bannedAt: { not: null } }, select: { id: true } });
  return (rows ?? []).map((row) => row.id).sort();
}

// Pending Ore is reversed, never edited: the ledger is append-only. The signed sum is reversed, so a leftover of either sign is
// cleared (onlyPositive reverses only a positive sum). With holdBanned (every review-desk step), a banned person's pending Ore is
// held instead: it stays pending, neither reversed nor confirmed, until the ban is lifted and a later review step settles it.
// Account erasure leaves holdBanned off: the person is leaving, so nothing is left held for them. Returns the total reversed.
export async function releasePendingFor(tx: Tx, ship: { id: string; title: string }, ids: readonly string[], why: string, now: Date, opts: { onlyPositive?: boolean; holdBanned?: boolean } = {}): Promise<number> {
  const reason = `${why.replace(/\.$/, "")} (${ship.title}).`.slice(0, 200);
  const frozen = new Set(opts.holdBanned ? await bannedAmong(tx, ids) : []);
  let total = 0;
  for (const personId of ids) {
    if (frozen.has(personId)) continue;
    const sum = await tx.ledgerEntry.aggregate({ where: { projectId: ship.id, personId, status: "pending", kind: { in: [...HOUR_CREDIT_KINDS] } }, _sum: { amountOre: true } });
    const pending = sum._sum.amountOre ?? 0;
    if (pending === 0 || (opts.onlyPositive && pending < 0)) continue;
    const checked = checkLedgerEntry({ amountOre: -pending, status: "pending", kind: "adjustment", reason });
    if (!checked.ok) throw new Error(checked.message);
    await tx.ledgerEntry.create({ data: { personId, projectId: ship.id, amountOre: checked.entry.amountOre, status: checked.entry.status, kind: checked.entry.kind, reason: checked.entry.reason, confirmedAt: null } });
    total += pending;
  }
  return total;
}
