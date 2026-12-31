// Taking back a first-pass reviewer's pay (Pixl's removeFirstPassPayout and the "void payout" boxes). Reviewer pay is a
// ReviewPayout row, never a ledger entry, so removing it marks the pending row cancelled: nobody's Ore balance moves. A row that
// is already paid is left alone. Every removal writes one audit row, which the review history and the ending score read.
import type { Prisma } from "../generated/prisma/client";
import { recordAudit } from "./audit";
import { oreOf, payoutTenths } from "./staff-pay";

export const PAYOUT_REMOVED_ACTION = "review.payout_removed";

export type PayoutRemoval = { kind: "removed"; reviewerId: string; amountOre: number } | { kind: "already-paid" } | { kind: "none" };

export async function removeFirstPassPayout(
  tx: Prisma.TransactionClient,
  input: { actorId: string; projectId: string; reviewerId: string | null; reason: string },
): Promise<PayoutRemoval> {
  if (!input.reviewerId) return { kind: "none" };
  // The newest first-pass row of this reviewer on this ship is the one for the cycle being undone.
  const row = await tx.reviewPayout.findFirst({
    where: { projectId: input.projectId, reviewerId: input.reviewerId, kind: "first-pass-approve" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (!row || row.status === "cancelled") return { kind: "none" };
  if (row.status !== "pending") return { kind: "already-paid" };
  const changed = await tx.reviewPayout.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "cancelled" } });
  if (changed.count === 0) return { kind: "already-paid" };
  await recordAudit(tx, {
    actorId: input.actorId,
    action: PAYOUT_REMOVED_ACTION,
    targetType: "project",
    targetId: input.projectId,
    reason: input.reason.slice(0, 500),
    before: { payoutId: row.id, status: "pending" },
    after: { payoutId: row.id, status: "cancelled", reviewerId: row.reviewerId, amountOre: oreOf(payoutTenths(row)), verdict: "payout_removed" },
  });
  return { kind: "removed", reviewerId: row.reviewerId, amountOre: oreOf(payoutTenths(row)) };
}

export function payoutRemovalNote(result: PayoutRemoval): string {
  if (result.kind === "removed") return ` The first-pass reviewer's ${result.amountOre} Ore pay was removed.`;
  if (result.kind === "already-paid") return " The first-pass pay was already marked paid, so it stays.";
  return "";
}

// The Ore of the first-pass pay that could still be removed, or null when there is none or it is already paid.
export async function pendingFirstPassPay(client: Prisma.TransactionClient, projectId: string, reviewerId: string | null): Promise<number | null> {
  if (!reviewerId) return null;
  const row = await client.reviewPayout.findFirst({
    where: { projectId, reviewerId, kind: "first-pass-approve" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { status: true, amountOre: true, amountTenths: true },
  });
  return row?.status === "pending" ? oreOf(payoutTenths(row)) : null;
}
