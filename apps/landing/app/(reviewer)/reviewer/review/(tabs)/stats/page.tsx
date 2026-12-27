import "@/reviewer-dash/app/_ui/stacked-table.css";
import Link from "next/link";
import { QueuePagination } from "../QueuePagination";
import { DEFAULT_PAY, payText } from "@/lib/platform/pay-settings";
import { loadPaySettings } from "@/lib/platform/pay-settings-data";
import { databaseConfigured } from "@/lib/platform/db";
import { paginate, queryValue, type Query } from "../queue-view";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { listStatsAudits, type ReviewAuditRow } from "@/reviewer-dash/lib/db";
import { ReviewVerdictChart, type VerdictWindow } from "@/reviewer-dash/app/_components/ReviewVerdictChart";
import { WEEKLY_REVIEW_MINIMUM, countReviewsSince, reviewWeekStartMs, isReviewVerdict, slackIdFromLabel, summarizeWindow, isApproval, standingHours } from "@/reviewer-dash/lib/reviewStats";
import { Badge, Card, CardHeader, EmptyRow, Flash, Muted, Table, TextLink, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { reviewerPlayerId, reviewerPlayerIds } from "../reviewerLinks";
import { FoodGrantsCard } from "./FoodGrantsCard";
import { earningsByReviewer } from "@/reviewer-dash/lib/reviewerRecords";

export const metadata = { title: "Review stats" };
export const dynamic = "force-dynamic";

interface ReviewerStats {
  reviewer: string;
  total: number;
  /** Outcome reviews since Saturday 00:00 UTC, against WEEKLY_REVIEW_MINIMUM. */
  thisWeek: number;
  /** Final and first-pass approvals. */
  approved: number;
  changes: number;
  /** Ban proposals and bans. */
  bans: number;
  /** New hours this reviewer approved, at either pass. An update's earlier hours are not counted again. */
  hours: number;
  earned: number;
  avgSeconds: number;
  lastActive: string;
}

// The sortable columns, in table order. Earned and Avg time are the owner's.
const COLUMNS = [
  { key: "name", label: "Reviewer" },
  { key: "total", label: "Reviews" },
  { key: "week", label: "This week" },
  { key: "approved", label: "Approved" },
  { key: "changes", label: "Changes" },
  { key: "bans", label: "Bans" },
  { key: "hours", label: "Hours approved" },
  { key: "earned", label: "Earned", ownerOnly: true },
  { key: "time", label: "Avg time", ownerOnly: true },
  { key: "active", label: "Last active" },
] as const;
type SortKey = (typeof COLUMNS)[number]["key"];

const SORTS: Record<SortKey, (a: ReviewerStats, b: ReviewerStats) => number> = {
  name: (a, b) => staffName(a.reviewer).localeCompare(staffName(b.reviewer)),
  total: (a, b) => a.total - b.total,
  week: (a, b) => a.thisWeek - b.thisWeek,
  approved: (a, b) => a.approved - b.approved,
  changes: (a, b) => a.changes - b.changes,
  bans: (a, b) => a.bans - b.bans,
  hours: (a, b) => a.hours - b.hours,
  earned: (a, b) => a.earned - b.earned,
  time: (a, b) => a.avgSeconds - b.avgSeconds,
  active: (a, b) => a.lastActive.localeCompare(b.lastActive),
};

function fmtDur(secs: number): string {
  if (secs <= 0) return "-";
  if (secs < 60) return `${Math.round(secs)}s`;
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  return `${(secs / 3600).toFixed(1)}h`;
}

export default async function ReviewStatsPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  const params = await searchParams;
  const audits = await listStatsAudits();
  // The board is open to anyone who can reach /review. Avg time stays
  // owner-only: it's a moderation signal about a reviewer, not a scoreboard
  // stat, and reading it as a ranking gets it wrong.
  const showAuditColumns = access.isOwner;

  // Calendar windows in UTC (packages/config's convention). "This week" is the
  // review week: Saturday 00:00 to Friday 23:59, not a rolling 7 days.
  const now = new Date();
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const weekStart = reviewWeekStartMs(now.getTime());
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const windowDefs: { key: string; label: string; since: number | null }[] = [
    { key: "all", label: "All time", since: null },
    { key: "day", label: "Today", since: dayStart },
    { key: "week", label: "This week", since: weekStart },
    { key: "month", label: "This month", since: monthStart },
  ];
  const verdictWindows: VerdictWindow[] = windowDefs.map((w) => ({
    key: w.key,
    label: w.label,
    ...summarizeWindow(audits, w.since, staffName),
  }));

  // Owners can open a reviewer's own builder page (the builders pages are
  // owner-only).

  const byReviewer = new Map<string, ReviewAuditRow[]>();
  // Only reviews make the table: a send back, an unship or a ban lift is in the history but is not a review.
  for (const a of audits.filter((row) => isReviewVerdict(row.verdict))) {
    const list = byReviewer.get(a.reviewer) ?? [];
    list.push(a);
    byReviewer.set(a.reviewer, list);
  }
  const earnings = await earningsByReviewer();
  // Worked out over the whole history: a later send back or revert is what takes hours away.
  const standing = standingHours(audits);
  const stats: ReviewerStats[] = [...byReviewer.entries()].map(([reviewer, rows]) => {
    const approved = rows.filter((r) => isApproval(r.verdict));
    const timed = rows.filter((r) => (r.total_seconds ?? 0) > 0);
    return {
      reviewer,
      total: rows.length,
      thisWeek: countReviewsSince(rows, weekStart),
      approved: approved.length,
      changes: rows.filter((r) => r.verdict === "needs_changes").length,
      bans: rows.filter((r) => r.verdict === "banned" || r.verdict === "first_pass_banned").length,
      hours: Math.round(approved.reduce((s, r) => s + (standing.get(r) ?? 0), 0) * 10) / 10,
      earned: earnings.get(reviewer) ?? 0,
      avgSeconds: timed.length > 0 ? timed.reduce((s, r) => s + r.total_seconds, 0) / timed.length : 0,
      lastActive: rows[0]?.created_at ?? "",
    };
  });

  const columns = COLUMNS.filter((column) => showAuditColumns || !("ownerOnly" in column));
  const sort = columns.find((column) => column.key === queryValue(params.sort))?.key ?? "total";
  // A name reads best A to Z, a figure biggest first.
  const firstDir = (key: SortKey) => (key === "name" ? "asc" : "desc");
  const asked = queryValue(params.dir);
  const dir = asked === "asc" || asked === "desc" ? asked : firstDir(sort);
  stats.sort((a, b) => SORTS[sort](a, b) * (dir === "asc" ? 1 : -1) || b.total - a.total);
  const pagination = paginate(stats, params);
  const reviewerIds = access.isOwner ? await reviewerPlayerIds(pagination.rows.map((row) => row.reviewer)) : new Map<string, string>();
  // A real reviewer's builder page is their own account.
  const personByLabel = new Map(audits.flatMap((row) => (row.actor_id ? [[row.reviewer, row.actor_id] as const] : [])));
  const reviewerLink = (label: string) => (access.isOwner ? (personByLabel.get(label) ?? reviewerPlayerId(reviewerIds, label)) : null);

  // The viewer's own week against the minimum. A new week starts Saturday 00:00 UTC.
  const mine = audits.filter((row) => (row.actor_id ? row.actor_id === access.session.personId : slackIdFromLabel(row.reviewer) === access.session.slackId));
  const myWeek = countReviewsSince(mine, weekStart);
  const myWeekPct = Math.min(100, Math.round((myWeek / WEEKLY_REVIEW_MINIMUM) * 100));
  const daysLeftInWeek = Math.max(1, Math.ceil((weekStart + 7 * 86_400_000 - now.getTime()) / 86_400_000));

  const headers = columns.map(({ key, label }) => {
    const active = key === sort;
    const next = active ? (dir === "desc" ? "asc" : "desc") : firstDir(key);
    return (
      <Link key={key} href={`/review/stats?sort=${key}&dir=${next}`} scroll={false} className="inline-flex items-center gap-1 whitespace-nowrap py-1 hover:underline">
        {label}
        {active && (
          <>
            <span aria-hidden="true">{dir === "desc" ? "↓" : "↑"}</span>
            <span className="sr-only">, sorted {dir === "desc" ? "high to low" : "low to high"}</span>
          </>
        )}
      </Link>
    );
  });

  return (
    <div className="flex flex-col gap-6">
      <Flash error={queryValue(params.error)} ok={queryValue(params.ok)} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm font-bold" title="A week runs from Saturday 00:00 UTC to Friday 23:59 UTC.">
          {myWeek >= WEEKLY_REVIEW_MINIMUM
            ? `Your week: ${myWeek} reviews, minimum reached.`
            : `Your week: ${myWeek} of ${WEEKLY_REVIEW_MINIMUM} reviews, ${daysLeftInWeek} day${daysLeftInWeek === 1 ? "" : "s"} left.`}
        </p>
        <div
          className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-[var(--sunken)] shadow-[inset_0_0_0_1px_var(--border-strong)]"
          role="progressbar"
          aria-label={`Reviews this week, of ${WEEKLY_REVIEW_MINIMUM} needed`}
          aria-valuenow={myWeekPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-[var(--accent-mark)]" style={{ width: `${myWeekPct}%` }} />
        </div>
      </div>
      {databaseConfigured() && <FoodGrantsCard personId={access.session.personId} />}
      <Card>
        <CardHeader title="Verdicts over time" icon="analytics" />
        <ReviewVerdictChart windows={verdictWindows} />
      </Card>

      <Card padding="flush">
        <CardHeader title="Reviewers" icon="leaders" count={stats.length} />
        <p className="hc-caption px-4 py-3 text-sm">{payText(databaseConfigured() ? await loadPaySettings() : DEFAULT_PAY, new Date())}</p>
        <div className="stk">
          <Table headers={headers}>
            {pagination.rows.map((s) => {
              const rushed = s.avgSeconds > 0 && s.avgSeconds < 60;
              return (
                <tr key={s.reviewer}>
                  <td className="font-bold break-words">
                    {reviewerLink(s.reviewer) ? (
                      <TextLink href={`/players/${reviewerLink(s.reviewer)}`}>{staffName(s.reviewer)}</TextLink>
                    ) : (
                      staffName(s.reviewer)
                    )}
                  </td>
                  <td className="hc-mono" data-label="Reviews">{s.total}</td>
                  <td
                    data-label="This week"
                    className={`hc-mono ${s.thisWeek >= WEEKLY_REVIEW_MINIMUM ? "font-bold" : "hc-muted"}`}
                    title={`Minimum is ${WEEKLY_REVIEW_MINIMUM} reviews a week`}
                  >
                    {s.thisWeek} / {WEEKLY_REVIEW_MINIMUM}
                  </td>
                  <td className="hc-mono font-bold" data-label="Approved">{s.approved}</td>
                  <td className="hc-mono" data-label="Changes">{s.changes}</td>
                  <td className="hc-mono" data-label="Bans">{s.bans}</td>
                  <td className="hc-mono" data-label="Hours approved">{s.hours}h</td>
                  {showAuditColumns && <td className="hc-mono whitespace-nowrap" data-label="Earned">{`${s.earned} Ore`}</td>}
                  {showAuditColumns && (
                    <td data-label="Avg time">
                      {rushed ? (
                        <span title="Under a minute per review. Rubber-stamping?">
                          <Badge tone="danger" icon="important">
                            {fmtDur(s.avgSeconds)}
                          </Badge>
                        </span>
                      ) : (
                        <span className="hc-mono">{fmtDur(s.avgSeconds)}</span>
                      )}
                    </td>
                  )}
                  <td className="whitespace-nowrap" data-label="Last active">
                    <Muted>{s.lastActive ? formatDate(s.lastActive) : "-"}</Muted>
                  </td>
                </tr>
              );
            })}
            {stats.length === 0 && <EmptyRow colSpan={headers.length} title="No reviews logged yet" icon="history" />}
          </Table>
        </div>
      </Card>
      <QueuePagination pagination={pagination} path="/review/stats" filters={{ sort, dir }} />
    </div>
  );
}
