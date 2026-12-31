// Staff pay (reviewing and fulfilment) as it lands, in tenths of an Ore. Each payment gets its own ledger row that reads what was
// paid (amountOre plus partTenths). amountOre, the part that can be spent, is the whole Ore this person's running total has just
// passed; the rest carries over to their next payment.
import type { Prisma } from "../generated/prisma/client";
import { addOre, checkLedgerEntry } from "./ledger";

export { addOre };

type StaffPaySource = "review" | "fulfilment";

export const oreOf = (tenths: number): number => tenths / 10;
// A review payout's amount. amountTenths is only missing on a row nothing has stored yet; the database fills it from amountOre.
export const payoutTenths = (row: { amountOre: number; amountTenths?: number | null }): number => row.amountTenths ?? row.amountOre * 10;

export async function creditStaffPay(tx: Prisma.TransactionClient, input: { personId: string; tenths: number; source: StaffPaySource; reason: string }, now: Date): Promise<void> {
  const { personId, tenths, source } = input;
  if (!Number.isSafeInteger(tenths) || tenths <= 0) return;
  const reason = input.reason.slice(0, 200);
  // Two payments to one person wait for each other, so both cannot count the same part Ore. It is the Person row the shop paths
  // lock first, so the two cannot wait on each other in a cycle; this strength still lets ledger rows reference the person.
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR NO KEY UPDATE`;
  const before = (await tx.staffPay.aggregate({ where: { personId }, _sum: { amountTenths: true } }))._sum.amountTenths ?? 0;
  await tx.staffPay.create({ data: { personId, source, amountTenths: tenths, reason, createdAt: now } });
  const whole = Math.floor((before + tenths) / 10) - Math.floor(before / 10);
  // A staff row may book no whole Ore yet, which the shared check refuses, so it is asked about the kind and reason with at least 1.
  const checked = checkLedgerEntry({ amountOre: Math.max(1, whole), status: "confirmed", kind: source === "review" ? "adjustment" : "fulfilment_payout", reason });
  if (!checked.ok) throw new Error(checked.message);
  await tx.ledgerEntry.create({ data: { personId, amountOre: whole, partTenths: tenths - whole * 10, status: "confirmed", kind: checked.entry.kind, reason: checked.entry.reason, confirmedAt: now } });
}
