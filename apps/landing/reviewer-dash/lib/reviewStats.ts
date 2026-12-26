import type { VerdictCounts } from "@/reviewer-dash/app/_components/ReviewVerdictChart";

// "Name (U0ABC123)" -> "U0ABC123", the format actorName() stamps into
// review_audits.reviewer, mod_actions.actor, etc. across the dashboard.
export function slackIdFromLabel(label: string): string | null {
  const m = label.match(/\(([^()]+)\)\s*$/);
  return m ? m[1] : null;
}

export function emptyCounts(): VerdictCounts {
  return { approved: 0, firstPass: 0, changes: 0, rejected: 0, banProposed: 0 };
}

// The verdicts that are a review. The rest - first_pass_needs_changes, sent_to_first_pass, unshipped, reverted and
// hours_deflated - are review-pipeline housekeeping. A ban proposal has its own bucket, apart from the final ban.
export function bucketFor(verdict: string): keyof VerdictCounts | null {
  if (verdict === "approved") return "approved";
  // Overturning a ban proposal at the final pass stands as a new first pass, by the person who overturned it.
  if (verdict === "first_pass_approved" || verdict === "ban_overturned") return "firstPass";
  if (verdict === "needs_changes") return "changes";
  if (verdict === "banned") return "rejected";
  if (verdict === "first_pass_banned") return "banProposed";
  return null;
}

interface AuditLike {
  reviewer: string;
  verdict: string;
  created_at: string;
}

// Every reviewer is expected to do at least this many reviews a week (Saturday
// 00:00 UTC to Friday 23:59 UTC, see reviewWeekStartMs). The stats page only
// shows progress against it, nothing is withheld for missing it.
export const WEEKLY_REVIEW_MINIMUM = 15;

const DAY_MS = 86_400_000;

// Start of the review week containing `nowMs`: the most recent Saturday 00:00
// UTC. A week runs Saturday to Friday, so Friday 23:59 UTC is its last minute.
export function reviewWeekStartMs(nowMs: number): number {
  const now = new Date(nowMs);
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysSinceSaturday = (now.getUTCDay() + 1) % 7;
  return dayStart - daysSinceSaturday * DAY_MS;
}

// Reviews logged since `since` (a UTC ms timestamp): the verdicts the chart counts. An unship or revert doesn't add to it.
export function countReviewsSince(audits: readonly AuditLike[], since: number): number {
  let n = 0;
  for (const a of audits) {
    if (!isReviewVerdict(a.verdict)) continue;
    if (new Date(a.created_at).getTime() >= since) n++;
  }
  return n;
}

// Whether an audit row is a review at all. A send back, an unship or a ban lift is in the history but is nobody's review.
export function isReviewVerdict(verdict: string): boolean {
  return bucketFor(verdict) !== null;
}

// Whether an audit row records what the reviewer opened and how long they took: every review verdict. An unship, a send back,
// a lifted ban, an hour correction and a revert record none of it.
export function showsChecks(row: { verdict: string }): boolean {
  return isReviewVerdict(row.verdict);
}

interface HoursLike {
  project_id: number;
  verdict: string;
  created_at: string;
  approved_hours: number | null;
  prior_hours?: number;
}

export const isApproval = (verdict: string): boolean => bucketFor(verdict) === "approved" || bucketFor(verdict) === "firstPass";

// The new hours each approval added, for the approvals that still stand. An update's earlier hours are not counted again. A
// revert or an unship takes back what came before it. A first pass is also thrown out when the ship is sent back or turned
// down before a final approval.
export function standingHours<T extends HoursLike>(audits: readonly T[]): Map<T, number> {
  const out = new Map<T, number>();
  const open = new Map<number, { firsts: T[]; finals: T[] }>();
  for (const row of [...audits].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const held = open.get(row.project_id) ?? { firsts: [], finals: [] };
    open.set(row.project_id, held);
    const added = Math.max(0, (Number(row.approved_hours) || 0) - (row.prior_hours ?? 0));
    if (bucketFor(row.verdict) === "approved") {
      out.set(row, added);
      // A first pass a final reviewer approved now stands with it: only a revert or an unship can take it back.
      held.finals.push(...held.firsts, row);
      held.firsts = [];
    } else if (bucketFor(row.verdict) === "firstPass") {
      out.set(row, added);
      held.firsts.push(row);
    } else if (row.verdict === "reverted" || row.verdict === "unshipped") {
      for (const gone of [...held.firsts, ...held.finals]) out.delete(gone);
      open.delete(row.project_id);
    } else if (["sent_back", "needs_changes", "banned"].includes(row.verdict)) {
      for (const gone of held.firsts) out.delete(gone);
      held.firsts = [];
    }
  }
  return out;
}

// A first pass only recommends hours. Nothing is credited until a final reviewer signs off.
export function creditWord(verdict: string): "recommended" | "credited" {
  return verdict === "first_pass_approved" || verdict === "ban_overturned" ? "recommended" : "credited";
}

// Verdict counts plus how many distinct reviewers submitted them, for one time
// window (`since` is a UTC ms timestamp, null = all time). A reviewer is keyed
// by Slack id when the label has one (so a renamed "Name (ID)" label is still
// one person) and counts only if they submitted a bucketed outcome verdict,
// so an unship or revert alone doesn't make someone an active reviewer.
export interface ReviewerCount {
  name: string;
  reviews: number;
}

// "Name (U0ABC123)" -> "Name" for display; the id stays out of the UI.
function displayName(label: string): string {
  return label.replace(/\s*\([^()]*\)\s*$/, "").trim() || label;
}

// `audits` is expected newest first (as the stats page queries it), so the
// first label seen for a Slack id is that reviewer's most recent name.
// `nameFor` turns the full "Name (SlackID)" label into what's shown.
export function summarizeWindow(
  audits: AuditLike[],
  since: number | null,
  nameFor: (label: string) => string = displayName,
): { counts: VerdictCounts; reviewers: number; reviewerList: ReviewerCount[] } {
  const counts = emptyCounts();
  const byReviewer = new Map<string, ReviewerCount>();
  for (const a of audits) {
    if (since !== null && new Date(a.created_at).getTime() < since) continue;
    const bucket = bucketFor(a.verdict);
    if (!bucket) continue;
    counts[bucket]++;
    const key = slackIdFromLabel(a.reviewer) ?? a.reviewer;
    const entry = byReviewer.get(key);
    if (entry) entry.reviews++;
    else byReviewer.set(key, { name: nameFor(a.reviewer), reviews: 1 });
  }
  const reviewerList = [...byReviewer.values()].sort(
    (a, b) => b.reviews - a.reviews || a.name.localeCompare(b.name),
  );
  return { counts, reviewers: reviewerList.length, reviewerList };
}
