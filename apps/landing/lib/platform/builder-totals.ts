// The builder page's Ore and approved hours. Server only, read only; the page is gated to staff.
//   ore / pendingOre   the person's ledger rows, so spending, adjustments and team splits are counted. Shown for a banned person
//                      too (their Ore is frozen, not gone).
//   approvedMinutes    per-person credit (credited-progress-data.ts): a teammate's kept minutes are theirs, and approved time
//                      stays through an update.
import { creditedProjects } from "./credited-progress-data";
import { db } from "./db";
import { balances, shownAmount } from "./ledger";

export type BuilderTotals = { ore: number; pendingOre: number; approvedMinutes: number };

export async function builderTotals(personId: string): Promise<BuilderTotals> {
  const [groups, projects] = await Promise.all([
    db().ledgerEntry.groupBy({ by: ["status"], where: { personId }, _sum: { amountOre: true, partTenths: true } }),
    creditedProjects(db(), personId),
  ]);
  const sums = balances(groups.map((group) => ({ status: group.status, amountOre: shownAmount(group._sum) })));
  return { ore: sums.confirmed, pendingOre: sums.pending, approvedMinutes: projects.reduce((sum, project) => sum + project.approvedMinutes, 0) };
}
