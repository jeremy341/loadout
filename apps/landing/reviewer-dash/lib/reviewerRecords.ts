// Per-reviewer figures read straight from the database: what each has earned in reviewer pay, and the reviews an ending score
// counts. Server only. Real reviews only, never sample ones.
import { databaseConfigured, db } from "@/lib/platform/db";
import { addOre } from "@/lib/platform/ledger";
import { PAYOUT_REMOVED_ACTION } from "@/lib/platform/payout-removal";
import { listPersonNames } from "@/lib/platform/review-data";
import { endingScores, type RemovedPass, type ScoredReview, type ScoreRow, type ScoringWindow } from "./endingScore";
import { labelOf, staffPeople } from "./real";

// Ore of reviewer pay, pending or paid, by the label the history uses ("Name (staff id)").
export async function earningsByReviewer(): Promise<Map<string, number>> {
  if (!databaseConfigured()) return new Map();
  const sums = await db().reviewPayout.groupBy({ by: ["reviewerId"], where: { status: { in: ["pending", "paid"] } }, _sum: { amountTenths: true } });
  const people = await staffPeople(sums.map((row) => row.reviewerId));
  const out = new Map<string, number>();
  for (const row of sums) {
    const person = people.get(row.reviewerId);
    const label = labelOf(person?.name ?? "", person?.handle ?? row.reviewerId);
    out.set(label, addOre(out.get(label) ?? 0, (row._sum.amountTenths ?? 0) / 10));
  }
  return out;
}

export type NamedScoreRow = ScoreRow & { name: string };

export async function endingScoreRows(window: ScoringWindow): Promise<NamedScoreRow[]> {
  const [rows, removals] = await Promise.all([
    db().auditEvent.findMany({
      // No upper bound: a removed first pass may be newer than the window, and endingScores needs it to drop the right review.
      // endingScores counts only what is inside the window.
      where: { targetType: "project", action: { startsWith: "review." }, createdAt: { gte: window.start } },
      select: { actorId: true, targetId: true, after: true, createdAt: true },
    }),
    db().auditEvent.findMany({ where: { targetType: "project", action: PAYOUT_REMOVED_ACTION }, select: { targetId: true, after: true, createdAt: true } }),
  ]);
  const reviews: ScoredReview[] = [];
  for (const row of rows) {
    const after = (row.after ?? {}) as Record<string, unknown>;
    // A pass on one's own ship, under an owner's exception, earns nothing.
    if (typeof after.verdict !== "string" || after.selfReview === true) continue;
    reviews.push({ reviewerId: row.actorId, projectId: row.targetId, verdict: after.verdict, at: row.createdAt });
  }
  const removed: RemovedPass[] = removals.map((row) => ({
    reviewerId: String(((row.after ?? {}) as Record<string, unknown>).reviewerId ?? ""),
    projectId: row.targetId,
    at: row.createdAt,
  }));
  const scored = endingScores(reviews, removed, window);
  const names = await listPersonNames(scored.map((row) => row.reviewerId));
  return scored.map((row) => ({ ...row, name: names.get(row.reviewerId) ?? "A reviewer" }));
}
