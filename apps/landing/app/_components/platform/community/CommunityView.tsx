import Link from "next/link";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, type EraSummary } from "@/lib/platform/community";
import type { EraContribution, EventRow, GoalRow, NewsRow } from "@/lib/platform/community-data";
import { CommunityHead } from "./CommunityHead";
import { EraHero } from "./EraHero";
import { EraLatest, EraSide } from "./EraSide";
import { NewsList } from "./NewsList";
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

// This Era, the front of Community, as plain props. The Era is the one torn sheet, with the viewer's part and the sealed line on a plate
// beside it. Under them the next team event and the shared goals, with the latest Era Points and the two latest notes at the side.
export function CommunityView({ era, sample, yours, latest, next, goals, news }: Readonly<Props>) {
  return (
    <>
      <CommunityHead title="Community" path={COMMUNITY_HOME}>
        Events and news for builders.
      </CommunityHead>

      {era ? (
        <>
          {sample ? (
            <Callout tone="info" title="Sample preview">
              <p>These Era points, thresholds, and contribution records are examples, not live community data.</p>
            </Callout>
          ) : null}
          <div className="cm-era-block">
            <EraHero state={era} />
            <EraSide yours={yours} state={era} />
          </div>
        </>
      ) : (
        <EmptyState className="pf-empty-wide">Coming soon. There is no live Era yet.</EmptyState>
      )}

      <div className="cm-era-sections">
        <div className="cm-era-main">
          <NextUp event={next} />
          <SharedGoals goals={goals} />
        </div>

        <div className="cm-era-aside">
          {era ? <EraLatest latest={latest} /> : null}
          <section className="cm-era-news cm-plate pf-plate" aria-labelledby="cm-era-news-title">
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
