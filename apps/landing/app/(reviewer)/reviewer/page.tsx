import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePage, can, landingFor } from "@/reviewer-dash/lib/guard";
import { loadOverview, type OverviewData } from "@/reviewer-dash/lib/deskViews";
import { waitingItems, type WaitingItem } from "@/reviewer-dash/lib/waiting";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { GrowthChart } from "@/reviewer-dash/app/_components/GrowthChart";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Mono,
  Muted,
  PageHeader,
  TextLink,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";

// What kind of event a feed row is. This is a category, not a status, so every kind is a plain label: a status shape here would
// say "done" or "problem" about an event that is neither.
const FEED_BADGE: Record<string, { label: string }> = {
  mod: { label: "Mod" },
  team: { label: "Team" },
  review: { label: "Review" },
};

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const RANGES = [14, 30, 60, 90];

// A feed row is a badge, the words, and the time. On a phone the time drops under the words (the words get the whole width);
// from 640px up the three sit on one line.
const ROW =
  "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 hc-list-row px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4";
const WHEN = "col-start-2 text-xs sm:col-start-3";

export default async function Overview({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const access = await requirePage("staff");
  // Only owners get the full overview. Everyone else lands on their own queue: reviewers on Review (their stats are a tab there),
  // helpers on tickets, fulfillers on orders.
  if (!access.isOwner) redirect(landingFor(access));
  const showModeration = can(access, "owner");
  const { range } = await searchParams;
  const days = RANGES.includes(Number(range)) ? Number(range) : 30;
  const loaded = await loadOverview({ days, moderation: showModeration, review: can(access, "reviewer") });

  const rangePicker = (
    <nav className="hc-segmented" aria-label="Chart range">
      <SlidingPill id="chart-range" />
      {RANGES.map((r) => (
        <Link
          key={r}
          href={r === 30 ? "/" : `/?range=${r}`}
          aria-current={r === days ? "page" : undefined}
          className="hc-segmented-item inline-flex items-center justify-center px-3"
        >
          {r}d
        </Link>
      ))}
    </nav>
  );

  const header = <PageHeader title="Overview" description="Everything happening across LOADOUT review." actions={rangePicker} />;
  if (loaded.source === "unavailable") {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <NotAvailableYet>No database is connected, so there are no figures to show yet.</NotAvailableYet>
      </div>
    );
  }
  const waiting = await waitingItems(access);

  return (
    <div className="flex flex-col gap-6">
      {header}
      <WaitingForYou items={waiting} />
      {loaded.source === "sample" && <DataNote kind="sample">These figures count fixture records.</DataNote>}
      <OverviewBody data={loaded.data} showModeration={showModeration} />
    </div>
  );
}

// The same counts as the sidebar (lib/waiting.ts). A count that could not be read is absent, so it is never reported as clear.
function WaitingForYou({ items }: { items: WaitingItem[] }) {
  const open = items.filter((item) => item.count > 0);
  return (
    <Card padding="flush">
      <CardHeader title="Waiting for you" icon="notification" />
      {open.length === 0 ? (
        <p className="hc-caption px-4 pb-4 text-sm">{items.length === 0 ? "The counts could not be read." : "Nothing is waiting."}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 px-4 pt-3 pb-4 sm:grid-cols-2 xl:grid-cols-3">
          {open.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className="flex h-full min-h-11 items-center rounded-[var(--r-control)] bg-[var(--sunken)] px-3 py-2 text-sm font-bold hover:bg-[var(--surface-hover)]">
                {item.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function OverviewBody({ data, showModeration }: { data: OverviewData; showModeration: boolean }) {
  const { stats, growth, recent, feed } = data;
  return (
    <>
      <OverviewStats stats={stats} showModeration={showModeration} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <GrowthChart title="Builders" series="players" kind="cumulative" points={growth.players} />
        </Card>
        <Card className="min-w-0">
          <GrowthChart title="Projects" series="projects" kind="cumulative" points={growth.projects} />
        </Card>
        {showModeration && (
          <Card className="min-w-0 lg:col-span-2">
            <GrowthChart title="Violations" series="violations" kind="daily" points={growth.violations} />
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RecentActivity feed={feed} />
        {showModeration && <LatestViolations recent={recent} />}
      </div>
    </>
  );
}

function OverviewStats({ stats, showModeration }: { stats: OverviewData["stats"]; showModeration: boolean }) {
  return (
    <StatTiles>
      <StatTile
        label="Builders"
        value={stats.players.toLocaleString()}
        icon="people-3"
        href="/players"
        hint={`+${stats.playersToday} today, +${stats.playersWeek} this week, +${stats.playersMonth} this month`}
      />
      <StatTile
        label="Projects"
        value={stats.projects.toLocaleString()}
        icon="rep"
        href="/projects"
        hint={stats.projectsWeek > 0 ? `+${stats.projectsWeek} this week` : undefined}
      />
      {showModeration && (
        <>
          <StatTile label="Violations, 7d" value={stats.violations7d.toLocaleString()} icon="important" tone="warning" href="/violations" />
          <StatTile label="Active bans" value={stats.activeBans.toLocaleString()} icon="private" tone="danger" href="/bans" />
        </>
      )}
    </StatTiles>
  );
}

function FeedRow({ item }: { item: OverviewData["feed"][number] }) {
  const badge = FEED_BADGE[item.kind] ?? FEED_BADGE.mod;
  return (
    <li className={ROW}>
      <Badge outline>{badge.label}</Badge>
      <div className="min-w-0">
        {item.href ? (
          <TextLink href={item.href} className="font-bold break-words">
            {item.text}
          </TextLink>
        ) : (
          <span className="font-bold break-words">{item.text}</span>
        )}
        {item.detail && <div className="line-clamp-2 text-sm hc-muted sm:truncate">{item.detail}</div>}
      </div>
      <Muted className={WHEN}>
        <Mono>{formatDateTime(item.when)}</Mono>
      </Muted>
    </li>
  );
}

function RecentActivity({ feed }: { feed: OverviewData["feed"] }) {
  return (
    <Card padding="flush">
      <CardHeader title="Recent activity" icon="history" />
      {feed.length === 0 ? (
        <EmptyState title="Nothing yet" icon="history" />
      ) : (
        <ul>
          {feed.map((item, i) => (
            <FeedRow key={i} item={item} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ViolationRow({ v }: { v: OverviewData["recent"][number] }) {
  return (
    <li className={ROW}>
      <Badge outline>{v.kind}</Badge>
      <div className="min-w-0">
        <TextLink href={`/players/${v.user_id}`} className="font-bold break-words">
          {v.users?.real_name || v.users?.display_name || v.user_id}
        </TextLink>
        <div className="line-clamp-2 text-sm hc-muted sm:truncate">&ldquo;{v.content}&rdquo;</div>
      </div>
      <Muted className={WHEN}>
        <Mono>{formatDateTime(v.created_at)}</Mono>
      </Muted>
    </li>
  );
}

function LatestViolations({ recent }: { recent: OverviewData["recent"] }) {
  return (
    <Card padding="flush">
      <CardHeader
        title="Latest violations"
        icon="important"
        action={
          <ButtonLink href="/violations" variant="ghost" size="sm">
            View all
          </ButtonLink>
        }
      />
      {recent.length === 0 ? (
        <EmptyState title="Squeaky clean" icon="checkmark-all">
          No violations yet.
        </EmptyState>
      ) : (
        <ul>
          {recent.map((v) => (
            <ViolationRow key={v.id} v={v} />
          ))}
        </ul>
      )}
    </Card>
  );
}
