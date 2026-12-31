// Totals for the Ledger page. Server only, read only. Zeros for a banned person.
import { db } from "./db";
import { earnedAndSpent, shownAmount } from "./ledger";

async function active(personId: string): Promise<boolean> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  return Boolean(person) && !person?.bannedAt;
}

// Earned and spent from the confirmed rows, grouped by kind (ledger.ts earnedAndSpent): a clawback lowers earned, a refund lowers spent.
export async function ledgerEarnedSpent(personId: string): Promise<{ earned: number; spent: number }> {
  if (!(await active(personId))) return { earned: 0, spent: 0 };
  const groups = await db().ledgerEntry.groupBy({ by: ["kind"], where: { personId, status: "confirmed" }, _sum: { amountOre: true, partTenths: true } });
  return earnedAndSpent(groups.map((group) => ({ kind: group.kind, amountOre: shownAmount(group._sum) })));
}

// The confirmed amounts of every entry newer than `row` (the list is newest first, ties broken by id). Lets a page of the
// ledger work out the balance after each of its rows without reading the whole history.
export async function confirmedNewerThan(personId: string, row: { createdAt: Date; id: string }): Promise<number> {
  if (!(await active(personId))) return 0;
  const sum = await db().ledgerEntry.aggregate({
    where: {
      personId,
      status: "confirmed",
      OR: [{ createdAt: { gt: row.createdAt } }, { createdAt: row.createdAt, id: { gt: row.id } }],
    },
    _sum: { amountOre: true, partTenths: true },
  });
  return shownAmount(sum._sum);
}
