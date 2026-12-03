import type { Metadata } from "next";
import Link from "next/link";
import "@/app/_components/platform/community-era.css";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { EraHero } from "@/app/_components/platform/community/EraHero";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { NextUp } from "@/app/_components/platform/community/NextUp";
import { SharedGoals } from "@/app/_components/platform/community/SharedGoals";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, eventStatus } from "@/lib/platform/community";
import { listEvents, listGoals, listNews } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Community - LOADOUT" };

// This Era, the front of Community: the Era first and largest, then the next team event, then the shared goals, then the two
// latest programme notes. Each section links to its own page; nothing here is a list of links to other pages.
export default async function CommunityPage() {
  const viewer = await requireViewer();
  const [events, goals, news] = await Promise.all([listEvents(viewer.id), listGoals(), listNews(2)]);
  const next = events.find((event) => {
    const status = eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null });
    return status === "upcoming" || status === "live";
  });

  return (
    <>
      <CommunityHead title="Community" sample>
        Where builders move the Era forward together.
      </CommunityHead>

      <div className="cm-era-block">
        <EraHero />
      </div>

      <p className="cm-closed">
        <Link href="/docs/eras">How Eras work</Link>
      </p>

      <div className="cm-era-sections">
        <NextUp event={next ?? null} />
        <SharedGoals goals={goals} />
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
