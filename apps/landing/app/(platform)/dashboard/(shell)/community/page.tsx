import type { Metadata } from "next";
import Link from "next/link";
import "@/app/_components/platform/community-era.css";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { EraHero } from "@/app/_components/platform/community/EraHero";
import { EraSide } from "@/app/_components/platform/community/EraSide";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { NextUp } from "@/app/_components/platform/community/NextUp";
import { SharedGoals } from "@/app/_components/platform/community/SharedGoals";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, ERA_GOAL_KEY, eventStatus } from "@/lib/platform/community";
import { eraContributions, listEvents, listGoals, listNews } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Community - LOADOUT" };

// This Era, the front of Community: the Era panel, the viewer's part, the sealed box and the latest Era Points, then the next
// team event, the other shared goals and the two latest programme notes. Each section links to its own page.
export default async function CommunityPage() {
  const viewer = await requireViewer();
  const [events, goals, news, contributions] = await Promise.all([listEvents(viewer.id), listGoals(), listNews(2), eraContributions(viewer.id)]);
  const next = events.find((event) => {
    const status = eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null });
    return status === "upcoming" || status === "live";
  });

  return (
    <>
      <CommunityHead title="Community">
        Where builders move the Era forward together.
      </CommunityHead>

      <div className="cm-era-block">
        <EraHero />
        <EraSide yours={contributions.yours} latest={contributions.latest} />
      </div>

      <p className="cm-closed cm-era-links">
        <Link href="/docs/eras">How Eras work</Link>
        <Link href="/dashboard/ideas">Ideas</Link>
      </p>

      <div className="cm-era-sections">
        <NextUp event={next ?? null} />
        <SharedGoals goals={goals.filter((goal) => goal.key !== ERA_GOAL_KEY)} />
      </div>

      <section className="cm-era-news" aria-labelledby="cm-era-news-title">
        <h2 id="cm-era-news-title" className="pf-z-heading">
          News
        </h2>
        {news.length === 0 ? (
          <EmptyState className="pf-paper">No news yet. The team writes a note here whenever there is something to tell builders.</EmptyState>
        ) : (
          <NewsList items={news} headingLevel={3} />
        )}
        <p className="cm-closed">
          <Link href={`${COMMUNITY_HOME}/news`}>All news</Link>
        </p>
      </section>
    </>
  );
}
