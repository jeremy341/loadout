import { databaseConfigured } from "@/lib/platform/db";
import { formatOre } from "@/lib/platform/ledger";
import { loadMyDesk, WAIT_DAYS, type DeskShip } from "@/lib/platform/my-desk";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { loadCountedAudits } from "@/reviewer-dash/lib/real";
import { countReviewsSince, reviewWeekStartMs, WEEKLY_REVIEW_MINIMUM } from "@/reviewer-dash/lib/reviewStats";
import { Card, CardHeader, Muted, TextLink, formatDate, formatDateTime } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "My desk" };
export const dynamic = "force-dynamic";

const QUEUE_NAMES = { software: "Software", hardware: "Hardware", spot: "Spot check" };

function hoursText(hours: number): string {
  return hours < 48 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`;
}

function Ships<T extends DeskShip>({ rows, empty, note }: { rows: T[]; empty: string; note: (row: T) => string }) {
  if (rows.length === 0) return <Muted className="text-sm">{empty}</Muted>;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.seq} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <TextLink href={`/review/${row.seq}`}>{row.title}</TextLink>
          <Muted className="text-xs">{note(row)}</Muted>
        </li>
      ))}
    </ul>
  );
}

export default async function MyDeskPage() {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!databaseConfigured()) return <Muted className="text-sm">My desk needs the database.</Muted>;
  const personId = access.session.personId;
  const now = new Date();
  const [audits, desk] = await Promise.all([loadCountedAudits(), loadMyDesk({ personId, isOwner: access.isOwner, canSecondPass: access.canSecondPass, reviewQueues: access.reviewQueues }, now)]);

  // The same count as Review stats: Saturday 00:00 UTC to Friday 23:59 UTC.
  const weekStart = reviewWeekStartMs(now.getTime());
  const week = countReviewsSince(audits.filter((row) => row.actor_id === personId), weekStart);
  const percent = Math.min(100, Math.round((week / WEEKLY_REVIEW_MINIMUM) * 100));
  const daysLeft = Math.max(1, Math.ceil((weekStart + 7 * 86_400_000 - now.getTime()) / 86_400_000));
  const waited = (row: DeskShip) => (row.since ? `waiting ${hoursText((now.getTime() - row.since.getTime()) / 3_600_000)}` : "");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm font-bold" title="A week runs from Saturday 00:00 UTC to Friday 23:59 UTC.">
          {week >= WEEKLY_REVIEW_MINIMUM
            ? `Your week: ${week} reviews, minimum reached.`
            : `Your week: ${week} of ${WEEKLY_REVIEW_MINIMUM} reviews, ${daysLeft} day${daysLeft === 1 ? "" : "s"} left.`}
        </p>
        <div
          className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-[var(--sunken)] shadow-[inset_0_0_0_1px_var(--border-strong)]"
          role="progressbar"
          aria-label={`Reviews this week, of ${WEEKLY_REVIEW_MINIMUM} needed`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-[var(--accent-mark)]" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Claimed and held" icon="view" />
          <Ships rows={desk.mine} empty="Nothing claimed or held." note={(row) => [row.claimed && "Claimed", row.held && "On hold", waited(row)].filter(Boolean).join(", ")} />
        </Card>
        <Card>
          <CardHeader title="Sent back, shipped again" icon="history" />
          <Ships rows={desk.resubmitted} empty="None of your sent-back ships is waiting." note={(row) => (row.heldForYouUntil ? `Held for you until ${formatDateTime(row.heldForYouUntil.toISOString())}` : "Open to any reviewer")} />
        </Card>
        <Card>
          <CardHeader title="Oldest waiting" icon="important" />
          <Ships rows={desk.oldest} empty="No ship is waiting in your queues." note={(row) => `${QUEUE_NAMES[row.queue]}, ${row.since ? `since ${formatDate(row.since.toISOString())}` : ""}`} />
        </Card>
        <Card>
          <CardHeader title="Pay and pace" icon="analytics" />
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            <dt>Pay pending</dt>
            <dd className="hc-mono text-right">{formatOre(desk.pay.pendingOre)}</dd>
            <dt>Pay paid</dt>
            <dd className="hc-mono text-right">{formatOre(desk.pay.paidOre)}</dd>
            <dt title={`Ship to first verdict, ships of your queues from the last ${WAIT_DAYS} days`}>Team median wait</dt>
            <dd className="hc-mono text-right">{desk.medianWaitHours === null ? "Not enough ships" : hoursText(desk.medianWaitHours)}</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}
