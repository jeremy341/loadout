import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePage, can, landingFor } from "@/reviewer-dash/lib/guard";
import { loadOverview, type OverviewData } from "@/reviewer-dash/lib/deskViews";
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
  Stat,
  StatGrid,
  TextLink,
  formatDateTime,
  type Tone,
} from "@/reviewer-dash/app/_ui/ui";

const FEED_BADGE: Record<string, { label: string; tone: Tone }> = {
  mod: { label: "Mod", tone: "warning" },
  team: { label: "Team", tone: "danger" },
  review: { label: "Review", tone: "success" },
};

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const RANGES = [14, 30, 60, 90];

const ROW = "flex items-center justify-between gap-4 border-b border-[var(--border)] px-4 py-3 last:border-b-0";

export default async function Overview({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const access = await requirePage("staff");
  // Only owners get the full overview. Reviewers land on their own stats,
  // helpers and fulfillers on their own queue.
  if (!access.isOwner) redirect(access.isReviewer ? "/review/stats" : landingFor(access));
  const showModeration = can(access, "owner");
  const { range } = await searchParams;
  const days = RANGES.includes(Number(range)) ? Number(range) : 30;
  const loaded = await loadOverview({ days, moderation: showModeration, review: can(access, "reviewer") });

  const rangePicker = (
    <nav className="hc-segmented" aria-label="Chart range">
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
  return (
    <div className="flex flex-col gap-6">
      {header}
      {loaded.source === "sample" && <DataNote kind="sample">These figures count fixture records.</DataNote>}
      <OverviewBody data={loaded.data} showModeration={showModeration} />
    </div>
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
    <StatGrid>
      <Stat
        label="Builders"
        value={stats.players.toLocaleString()}
        icon="people-3"
        href="/players"
        hint={`+${stats.playersToday} today, +${stats.playersWeek} this week, +${stats.playersMonth} this month`}
      />
      <Stat
        label="Projects"
        value={stats.projects.toLocaleString()}
        icon="rep"
        href="/projects"
        hint={stats.projectsWeek > 0 ? `+${stats.projectsWeek} this week` : undefined}
      />
      {showModeration && (
        <>
          <Stat label="Violations, 7d" value={stats.violations7d.toLocaleString()} icon="important" tone="warning" href="/violations" />
          <Stat label="Active bans" value={stats.activeBans.toLocaleString()} icon="private" tone="danger" href="/bans" />
        </>
      )}
    </StatGrid>
  );
}

function FeedRow({ item }: { item: OverviewData["feed"][number] }) {
  const badge = FEED_BADGE[item.kind] ?? FEED_BADGE.mod;
  return (
    <li className={ROW}>
      <div className="flex min-w-0 items-center gap-3">
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <div className="min-w-0">
          {item.href ? (
            <TextLink href={item.href} className="font-bold">
              {item.text}
            </TextLink>
          ) : (
            <span className="font-bold">{item.text}</span>
          )}
          {item.detail && <div className="truncate text-sm hc-muted">{item.detail}</div>}
        </div>
      </div>
      <Muted className="shrink-0 text-xs">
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
      <div className="flex min-w-0 items-center gap-3">
        <Badge tone={v.kind === "chat" ? "warning" : "danger"}>{v.kind}</Badge>
        <div className="min-w-0">
          <TextLink href={`/players/${v.user_id}`} className="font-bold">
            {v.users?.real_name || v.users?.display_name || v.user_id}
          </TextLink>
          <div className="truncate text-sm hc-muted">&ldquo;{v.content}&rdquo;</div>
        </div>
      </div>
      <Muted className="shrink-0 text-xs">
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
