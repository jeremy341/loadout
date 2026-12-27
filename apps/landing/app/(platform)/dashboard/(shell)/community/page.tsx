import type { Metadata } from "next";
import { EraHero } from "@/app/_components/platform/community/EraHero";
import { EventList } from "@/app/_components/platform/community/EventList";
import { Leaderboard } from "@/app/_components/platform/community/Leaderboard";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { SharedGoals } from "@/app/_components/platform/community/SharedGoals";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { ERA_GOAL_KEY, eraPreviewFor, eventStatus, parseLeaderboardRange, type EraSummary } from "@/lib/platform/community";
import { leaderboard, listEvents, listGoals, listNews } from "@/lib/platform/community-data";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Community - LOADOUT" };

// The whole of Community: the Era first, then the shared goals if there are any, the events to come, the team's notes and the
// leaderboard. Brief: .ulpi/design/community.md.
export default async function CommunityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const range = parseLeaderboardRange((await searchParams).range);
  const [events, goals, news, board, currentEra] = await Promise.all([
    listEvents(viewer.id),
    listGoals(),
    listNews(),
    leaderboard(range, viewer.id),
    readCurrentEraPoints(viewer.id),
  ]);
  const liveEra: EraSummary | null = currentEra
    ? {
        name: currentEra.era.name,
        points: currentEra.calculation.totalPoints,
        threshold: currentEra.era.targetPoints,
        ready: currentEra.calculation.readyToAdvance,
        targetProvisional: currentEra.era.targetIsProvisional,
      }
    : null;
  const era = liveEra ?? eraPreviewFor();
  const now = new Date();
  const coming = events.filter((event) => eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null }, now) !== "ended");
  const shared = goals.filter((goal) => goal.key !== ERA_GOAL_KEY);

  return (
    <>
      <PageHeader title="Community" lead="What everyone is building toward, and what is coming up." />

      <div className="cm-page">
        {era ? <EraHero state={era} yours={currentEra ? currentEra.yours : null} sample={!currentEra} /> : <EmptyState>Coming soon. There is no live Era yet.</EmptyState>}

        {shared.length > 0 ? (
          <section id="goals" className="cm-part" aria-labelledby="cm-goals-title">
            <h2 id="cm-goals-title" className="pf-z-heading">Shared goals</h2>
            <SharedGoals goals={shared} />
          </section>
        ) : null}

        <section id="events" className="cm-part" aria-labelledby="cm-events-title">
          <h2 id="cm-events-title" className="pf-z-heading">Events</h2>
          <EventList events={coming} now={now} />
        </section>

        <section id="news" className="cm-part" aria-labelledby="cm-news-title">
          <h2 id="cm-news-title" className="pf-z-heading">News</h2>
          <div>
            <NewsList items={news} />
          </div>
        </section>

        <section id="leaderboard" className="cm-part" aria-labelledby="cm-leader-title">
          <h2 id="cm-leader-title" className="pf-z-heading">Leaderboard</h2>
          <div className="cm-part-body">
            <Leaderboard rows={board.rows} range={board.range} asOf={board.asOf} />
          </div>
        </section>
      </div>
    </>
  );
}
