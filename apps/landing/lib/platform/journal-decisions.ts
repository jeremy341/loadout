import type { Prisma } from "../generated/prisma/client";

// A reviewer's per-entry decisions belong to one review cycle. They are cleared when that cycle is thrown away: the builder ships
// again, or a final reviewer sends the ship back to the first pass. Losing or retaking a claim keeps them. Entries approved on an
// earlier ship are never touched.
export async function clearJournalDecisions(tx: Prisma.TransactionClient, projectId: string): Promise<void> {
  await tx.journalEntry.updateMany({ where: { projectId, status: { not: "approved" } }, data: { reviewAction: null, keptMinutes: null, reviewReason: null } });
}
