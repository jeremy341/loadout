import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, type EraSummary } from "@/lib/platform/community";
import type { EraContribution, EventRow, GoalRow, NewsRow } from "@/lib/platform/community-data";
import { CommunityHead } from "./CommunityHead";
import { EraHero } from "./EraHero";
import { EraLatest } from "./EraSide";
import { NewsLines } from "./NewsList";
import { NextUp } from "./NextUp";
import { SharedGoals } from "./SharedGoals";
import "../community-era.css";

type Props = {
  // The Era on show, or null when none is live. `sample` marks preview figures.
  era: EraSummary | null;
  sample: boolean;
  yours: number;
  latest: readonly EraContribution[];
  // The soonest event that has not ended.
  next: EventRow | null;
  goals: readonly GoalRow[];
  news: readonly NewsRow[];
};

// This Era, the front of Community, as plain props. The Era's sheet first, then the next team event beside the latest Era Points, then
// the shared goals, one row each, beside the two latest notes.
export function CommunityView({ era, sample, yours, latest, next, goals, news }: Readonly<Props>) {
  return (
    <>
      <CommunityHead title="Community" path={COMMUNITY_HOME}>
        Events and news for builders.
      </CommunityHead>

      {era ? (
        <>
          {sample ? (
            <p className="cm-sample">
              <strong>Sample preview</strong> These Era points, thresholds, and contribution records are examples, not live community data.
            </p>
          ) : null}
          <EraHero state={era} yours={yours} />
        </>
      ) : (
        <EmptyState className="pf-empty-wide">Coming soon. There is no live Era yet.</EmptyState>
      )}

      <div className="cm-era-pair">
        <NextUp event={next} />
        {era && latest.length > 0 ? <EraLatest latest={latest} /> : null}
      </div>

      <div className="cm-era-sections">
        <SharedGoals goals={goals} />

        <section className="cm-era-news pf-paper pf-z-sheet" aria-labelledby="cm-era-news-title">
          <h2 id="cm-era-news-title" className="pf-z-heading">
            News
          </h2>
          {news.length === 0 ? (
            <p className="cm-empty">No news yet. The team writes a note here whenever there is something to tell builders.</p>
          ) : (
            <NewsLines items={news} />
          )}
          <p className="cm-closed">
            <Button variant="tag" href={COMMUNITY_HOME + "/news"}>All news</Button>
          </p>
        </section>
      </div>
    </>
  );
}
