import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { ExploreFeed } from "@/app/_components/platform/ExploreFeed";
import { ExploreSearch } from "@/app/_components/platform/ExploreSearch";
import { SavedStatus } from "@/app/_components/platform/SaveButton";
import { countBookmarks } from "@/lib/platform/discover-data";
import { emptyResultsKind, exploreHref, parseExploreParams, projectCountLine } from "@/lib/platform/explore";
import { decodeCursor, encodeCursor, prevCursor } from "@/lib/platform/explore-feed";
import { loadFeedPage } from "@/lib/platform/explore-feed-data";
import { requireViewer } from "@/lib/platform/session";
import { EXPLORE_TABS } from "@/lib/platform/nav";
import "@/app/_components/platform/explore.css";

export const metadata: Metadata = { title: "Explore - LOADOUT" };

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const raw = await searchParams;
  const { q, track, saved } = parseExploreParams(raw);
  const offset = decodeCursor(raw.cursor);
  const [savedCount, feed] = await Promise.all([countBookmarks(viewer.id), loadFeedPage(viewer.id, { q, track, saved }, offset)]);
  // A cursor past the end (an old link) goes back to the first page.
  if (feed.cards.length === 0 && offset > 0) redirect(exploreHref({ q, track, saved }));
  const filter = { q, track, saved };
  const clear = exploreHref({ q: "", track: null, saved: false });
  const earlier = prevCursor(offset);

  return (
    <>
      <PageHeader title="Explore" lead="See what other builders are making. Every project is public, drafts included." />

      <div className="pf-rows">
      <Tabs className="pf-section-tabs" label="Explore sections" items={EXPLORE_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} value="/dashboard/explore" />

      <ExploreSearch q={q} track={track} saved={saved} savedCount={savedCount} />

      <SavedStatus className="pf-explore-saved-status" />

      {feed.cards.length === 0 ? (
        <Empty q={q} saved={saved} filtered={q !== "" || track !== null || saved} anySaved={savedCount > 0} clear={clear} track={track} />
      ) : (
        <section className="pf-explore-results" aria-label="Projects">
          <p className="pf-explore-count pf-sr" role="status">{projectCountLine(feed.total)}</p>
          {q !== "" || track !== null || saved ? <Link className="pf-explore-reset" href={clear}>Clear</Link> : null}
          {saved ? <p className="pf-hint pf-explore-private">Only you can see this list.</p> : null}
          <ExploreFeed
            key={`${q}|${track ?? ""}|${saved ? 1 : 0}|${offset}`}
            initial={feed.cards}
            next={feed.next}
            total={feed.total}
            offset={offset}
            filter={filter}
            nextHref={feed.next ? exploreHref({ q, track, saved, cursor: feed.next }) : null}
            prevHref={earlier ? exploreHref({ q, track, saved, cursor: earlier === encodeCursor(0) ? null : earlier }) : null}
          />
        </section>
      )}
      </div>
    </>
  );
}

function Empty({ q, saved, filtered, anySaved, clear, track }: { q: string; saved: boolean; filtered: boolean; anySaved: boolean; clear: string; track: string | null }) {
  if (!filtered) return <EmptyState className="pf-paper">No projects yet. Projects from builders show up here as soon as they are created, drafts included.</EmptyState>;
  const kind = emptyResultsKind({ q, saved }, anySaved);
  return (
    <>
      <p className="pf-explore-count pf-sr" role="status">{projectCountLine(0)}</p>
      {kind === "saved-none" ? (
        <EmptyState className="pf-paper">You have not saved anything yet. Press the star on a project to keep it here.</EmptyState>
      ) : kind === "saved-no-match" ? (
        <EmptyState className="pf-paper" action={<Link href={exploreHref({ q: "", track, saved })}>Clear the search</Link>}>No saved projects match.</EmptyState>
      ) : (
        <EmptyState className="pf-paper" action={<Link href={clear}>Clear the search</Link>}>No projects match.</EmptyState>
      )}
    </>
  );
}
