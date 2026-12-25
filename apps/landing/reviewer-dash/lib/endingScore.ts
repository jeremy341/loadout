// The ending score (Pixl's lib/endingScore.ts): points for the reviews given inside a set window. Pure. An approval is worth more
// than sending a ship back, so the last stretch isn't spent bouncing everything. LOADOUT's dates are not decided, so the window is
// read from LOADOUT_ENDING_SCORE_START and LOADOUT_ENDING_SCORE_END, and there is no score while either is unset.

// Hidden for now (owner, 25 Dec 2026): no link to it and its page is not found. Set to true to bring it back.
export const ENDING_SCORE_SHOWN: boolean = false;

export const APPROVAL_POINTS = 3;
export const RETURN_POINTS = 1;
const APPROVALS = new Set(["approved", "first_pass_approved"]);
const RETURNS = new Set(["needs_changes", "banned", "first_pass_banned"]);

export type ScoringWindow = { start: Date; end: Date };

export function scoringWindow(env: Record<string, string | undefined> = process.env): ScoringWindow | null {
  const start = new Date((env.LOADOUT_ENDING_SCORE_START ?? "").trim() || Number.NaN);
  const end = new Date((env.LOADOUT_ENDING_SCORE_END ?? "").trim() || Number.NaN);
  return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start ? null : { start, end };
}

export type ScoredReview = { reviewerId: string; projectId: string; verdict: string; at: Date };
// A first pass whose pay an owner or final reviewer took back: it earns no points either.
export type RemovedPass = { reviewerId: string; projectId: string; at: Date };

export type ScoreRow = { rank: number; reviewerId: string; approvals: number; returns: number; points: number };

// The reviews that still stand: each removed first-pass pay drops that reviewer's latest earlier first pass on that project.
export function withoutRemovedPasses<T extends ScoredReview>(reviews: readonly T[], removed: readonly RemovedPass[]): T[] {
  const inOrder = [...reviews].sort((a, b) => a.at.getTime() - b.at.getTime());
  const dropped = new Set<T>();
  for (const removal of removed) {
    for (let i = inOrder.length - 1; i >= 0; i--) {
      const review = inOrder[i];
      if (dropped.has(review) || review.verdict !== "first_pass_approved") continue;
      if (review.reviewerId !== removal.reviewerId || review.projectId !== removal.projectId || review.at > removal.at) continue;
      dropped.add(review);
      break;
    }
  }
  return reviews.filter((review) => !dropped.has(review));
}

export function endingScores(reviews: readonly ScoredReview[], removed: readonly RemovedPass[], window: ScoringWindow): ScoreRow[] {
  const inOrder = withoutRemovedPasses(reviews.filter((review) => APPROVALS.has(review.verdict) || RETURNS.has(review.verdict)), removed);
  const totals = new Map<string, Omit<ScoreRow, "rank">>();
  for (const review of inOrder) {
    if (review.at < window.start || review.at > window.end) continue;
    const row = totals.get(review.reviewerId) ?? { reviewerId: review.reviewerId, approvals: 0, returns: 0, points: 0 };
    if (APPROVALS.has(review.verdict)) {
      row.approvals++;
      row.points += APPROVAL_POINTS;
    } else {
      row.returns++;
      row.points += RETURN_POINTS;
    }
    totals.set(review.reviewerId, row);
  }
  const sorted = [...totals.values()].sort((a, b) => b.points - a.points || b.approvals - a.approvals || a.reviewerId.localeCompare(b.reviewerId));
  // Equal points share a rank, and the next rank counts everyone above (1, 1, 3).
  return sorted.map((row) => ({ ...row, rank: sorted.findIndex((other) => other.points === row.points) + 1 }));
}

// "3 days 4 hours left", "Starts 2 Jan at 00:00 UTC" and the like.
export function timeLeft(window: ScoringWindow, now: Date): { open: boolean; text: string } {
  if (now > window.end) return { open: false, text: "Scoring has ended" };
  const until = (to: Date): string => {
    const hours = Math.max(1, Math.ceil((to.getTime() - now.getTime()) / 3_600_000));
    const days = Math.floor(hours / 24);
    const rest = hours % 24;
    const day = days === 0 ? "" : `${days} day${days === 1 ? "" : "s"}`;
    const hour = rest === 0 ? "" : `${rest} hour${rest === 1 ? "" : "s"}`;
    return [day, hour].filter(Boolean).join(" ");
  };
  return now < window.start ? { open: false, text: `Starts in ${until(window.start)}` } : { open: true, text: `${until(window.end)} left` };
}
