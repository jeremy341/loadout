import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/expedition-missions.css";
import { ExpeditionFilters } from "@/app/_components/platform/expeditions/ExpeditionFilters";
import { PageNote } from "@/app/_components/platform/PageNote";
import { ExpeditionPager } from "@/app/_components/platform/expeditions/ExpeditionPager";
import { MissionCard } from "@/app/_components/platform/expeditions/MissionCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import { expeditionsHref, expeditionsSamplePreviewOn, filterMissions, missionStatus, MISSIONS, pageMissions, parseExpeditionsQuery, sortByState, statusCounts } from "@/lib/platform/expeditions";
import { TRACKS } from "@/lib/platform/progress";
import { requireViewer } from "@/lib/platform/session";
import { trackSlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Expeditions - LOADOUT" };

const TRACK_OPTIONS = TRACKS.map((track) => ({ value: trackSlug(track), label: track }));

// Expeditions: guided missions a builder follows to learn a skill (plans/ROADMAP.md, Expeditions). The layout follows Stasis Discover
// (one search, one card grid, pages by link) in our pixel style. Open work comes first, so the state of each expedition is
// a word on its card and there are no group headings or status filter. The old ?status= address goes back to the list.
// A builder equips an expedition on a project; submissions open with the release. The missions are a proposed fixture.
export default async function ExpeditionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  if (!expeditionsSamplePreviewOn()) {
    return (
      <>
        <PageHeader title="Expeditions" />
        <EmptyState>Expeditions are not open yet.</EmptyState>
      </>
    );
  }

  const raw = await searchParams;
  const query = parseExpeditionsQuery(raw);
  if (raw.status !== undefined) redirect(expeditionsHref({ track: query.track }));

  const { progress, equipped } = await viewerExpeditions(viewer.id);
  const matches = filterMissions(MISSIONS, query);
  const sorted = sortByState(matches, progress);
  const { items, page, pages, total } = pageMissions(sorted, query.page);
  const counts = statusCounts(matches, progress);
  const filtered = query.q !== "" || query.track !== null;
  // The expedition under way leads the unfiltered first page. A search or a later page is a plain list.
  const lead = !filtered && page === 1 && items[0] && missionStatus(items[0], progress) === "in-progress" ? items[0].id : null;

  return (
    <>
      <PageHeader title="Expeditions" lead="Guided missions, one skill at a time. Equip one on a project and its hours count." />
      <PageNote label="Sample preview">Mission details, rewards, and progress are examples, not live data.</PageNote>

      <ExpeditionFilters q={query.q} track={query.track ? trackSlug(query.track) : ""} tracks={TRACK_OPTIONS} />

      <p className="ex-count" role="status">
        {total} {total === 1 ? "expedition" : "expeditions"}
        {total > 0 ? ". " + counts["in-progress"] + " in progress, " + counts.available + " ready, " + counts.locked + " locked, " + counts.done + " done." : "."}
      </p>

      {total === 0 ? (
        filtered ? (
          <EmptyState action={<Button variant="secondary" href="/dashboard/shop/expeditions">Clear the search</Button>}>No expeditions match.</EmptyState>
        ) : (
          <EmptyState>No expeditions are listed yet.</EmptyState>
        )
      ) : (
        <>
          <ul className="ex-grid">
            {items.map((mission) => (
              <li key={mission.id} data-lead={mission.id === lead || undefined}>
                <MissionCard lead={mission.id === lead} mission={mission} status={missionStatus(mission, progress)} progress={progress} equippedOn={equipped.find((row) => row.active && row.expeditionId === mission.id)?.projectTitle} />
              </li>
            ))}
          </ul>
          <ExpeditionPager query={query} page={page} pages={pages} />
        </>
      )}
    </>
  );
}
