import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { emptyResultsKind, exploreHref, isFiltered, projectCountLine } from "@/lib/platform/explore";
import { encodeCursor, prevCursor, type FeedCard } from "@/lib/platform/explore-feed";
import { EXPLORE_TABS } from "@/lib/platform/nav";
import { ExploreFeed } from "./ExploreFeed";
import { ExploreSearch } from "./ExploreSearch";
import { SavedStatus } from "./SaveButton";
import { SectionLine } from "./SectionLine";
import "./filter-rows.css";
import "./explore.css";

type Filter = { q: string; track: string | null; saved: boolean };

type Props = {
  filter: Filter;
  savedCount: number;
  // One page of cards, the cursor of the page after it (null at the end) and how many projects match in all.
  feed: { cards: FeedCard[]; next: string | null; total: number };
  // How many projects come before this page.
  offset: number;
};

const CLEAR = exploreHref({ q: "", track: null, saved: false });

function listName({ q, track, saved }: Filter): string {
  if (saved) return "Saved projects";
  if (q !== "") return "Search results";
  return track ? `${track} projects` : "All projects";
}

function NothingHere({ filter, anySaved }: Readonly<{ filter: Filter; anySaved: boolean }>) {
  if (!isFiltered(filter)) {
    return <EmptyState className="pf-empty-wide">No projects yet. Projects from builders show up here as soon as they are created, drafts included.</EmptyState>;
  }
  const kind = emptyResultsKind(filter, anySaved);
  if (kind === "saved-none") return <EmptyState className="pf-empty-wide">You have not saved anything yet. Press the star on a project to keep it here.</EmptyState>;
  const savedOnly = kind === "saved-no-match";
  return (
    <EmptyState className="pf-empty-wide" action={<Link href={savedOnly ? exploreHref({ ...filter, q: "" }) : CLEAR}>Clear the search</Link>}>
      {savedOnly ? "No saved projects match." : "No projects match."}
    </EmptyState>
  );
}

// The Explore list as plain props: the page loads the cards, this draws them. The sections and the search share one row, then a line
// names the list and counts it, then the one grid of project cards.
export function ExploreView({ filter, savedCount, feed, offset }: Readonly<Props>) {
  const { q, track, saved } = filter;
  const earlier = prevCursor(offset);

  return (
    <>
      <PageHeader title="Explore" lead="See what other builders are making." />

      <div className="pf-rows">
        <div className="pf-find-bar">
          <Tabs className="pf-section-tabs" label="Explore sections" items={EXPLORE_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} value="/dashboard/explore" />
          <ExploreSearch q={q} track={track} saved={saved} savedCount={savedCount} />
        </div>

        <SavedStatus className="pf-explore-saved-status" />

        <section className="pf-explore-results" aria-labelledby="explore-list-heading">
          <SectionLine id="explore-list-heading" title={listName(filter)}>
            <p className="pf-sg-count pf-explore-count" role="status">{projectCountLine(feed.total)}</p>
          </SectionLine>
          {feed.cards.length === 0 ? (
            <NothingHere filter={filter} anySaved={savedCount > 0} />
          ) : (
            <>
              {isFiltered(filter) ? (
                <div className="pf-explore-sub">
                  {saved ? <p className="pf-explore-private">Only you can see this list.</p> : null}
                  <Link className="pf-explore-reset" href={CLEAR}>Clear</Link>
                </div>
              ) : null}
              <ExploreFeed
                key={`${q}|${track ?? ""}|${saved ? 1 : 0}|${offset}`}
                initial={feed.cards}
                next={feed.next}
                total={feed.total}
                offset={offset}
                filter={filter}
                nextHref={feed.next ? exploreHref({ ...filter, cursor: feed.next }) : null}
                prevHref={earlier ? exploreHref({ ...filter, cursor: earlier === encodeCursor(0) ? null : earlier }) : null}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}
