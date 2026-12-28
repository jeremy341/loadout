import type { Metadata } from "next";
import Link from "next/link";
import "@/app/_components/platform/community-era.css";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { EraHero } from "@/app/_components/platform/community/EraHero";
import { EraLatest, EraSide } from "@/app/_components/platform/community/EraSide";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { NextUp } from "@/app/_components/platform/community/NextUp";
import { SharedGoals } from "@/app/_components/platform/community/SharedGoals";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, ERA_GOAL_KEY, eraPreviewFor, eventStatus, type EraSummary } from "@/lib/platform/community";
import { eraContributions, listEvents, listGoals, listNews } from "@/lib/platform/community-data";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Community - LOADOUT" };

// This Era, the front of Community: the Era panel is the one main thing, with the viewer's part and the sealed line under it. Below,
// the next team event and the shared goals, with the latest Era Points and the two latest programme notes beside them.
export default async function CommunityPage() {
  const viewer = await requireViewer();
  const [events, goals, news, currentEra] = await Promise.all([
    listEvents(viewer.id),
    listGoals(),
    listNews(2),
    readCurrentEraPoints(viewer.id),
  ]);
  const liveState: EraSummary | null = currentEra
    ? {
        name: currentEra.era.name,
        points: currentEra.calculation.totalPoints,
        threshold: currentEra.era.targetPoints,
        ready: currentEra.calculation.readyToAdvance,
        targetProvisional: currentEra.era.targetIsProvisional,
      }
    : null;
  const era = liveState ?? eraPreviewFor();
  const samplePreview = currentEra === null && era !== null;
  const contributions = currentEra ?? (era ? await eraContributions(viewer.id) : { yours: 0, latest: [] });
  const next = events.find((event) => {
    const status = eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null });
    return status === "upcoming" || status === "live";
  });

  return (
    <>
      <CommunityHead title="Community">
        Events and news for builders.
      </CommunityHead>

      {era ? (
        <>
          {samplePreview ? (
            <Callout tone="info" title="Sample preview">
              <p>These Era points, thresholds, and contribution records are examples, not live community data.</p>
            </Callout>
          ) : null}
          <div className="cm-era-block">
            <EraHero state={era} />
            <EraSide yours={contributions.yours} state={era} />
          </div>
        </>
      ) : (
        <EmptyState>Coming soon. There is no live Era yet.</EmptyState>
      )}

      <div className="cm-era-sections">
        <div className="cm-era-main">
          <NextUp event={next ?? null} />
          <SharedGoals goals={goals.filter((goal) => goal.key !== ERA_GOAL_KEY)} />
        </div>

        <div className="cm-era-aside">
          {era ? <EraLatest latest={contributions.latest} /> : null}
          <section className="cm-era-news" aria-labelledby="cm-era-news-title">
            <h2 id="cm-era-news-title" className="pf-z-heading">
              News
            </h2>
            {news.length === 0 ? (
              <p className="cm-empty">No news yet. The team writes a note here whenever there is something to tell builders.</p>
            ) : (
              <NewsList items={news} headingLevel={3} />
            )}
            <p className="cm-closed">
              <Link href={COMMUNITY_HOME + "/news"}>All news</Link>
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
