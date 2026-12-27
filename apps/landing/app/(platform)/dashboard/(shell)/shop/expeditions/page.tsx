import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import "@/app/_components/platform/expedition-missions.css";
import { PageNote } from "@/app/_components/platform/PageNote";
import { MissionCard } from "@/app/_components/platform/expeditions/MissionCard";
import { StepMeter } from "@/app/_components/platform/expeditions/StepMeter";
import { PixelSprite } from "@/app/_components/platform/PixelSprite";
import { missionSprite } from "@/app/_components/platform/expeditions/mission-art";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import { expeditionsSamplePreviewOn, isDone, missionById, missionStatus, MISSIONS, nextAction, stepsDone, stepsLabel } from "@/lib/platform/expeditions";
import { TRACKS } from "@/lib/platform/progress";
import { requireViewer } from "@/lib/platform/session";
import { trackBySlug, trackSlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Expeditions - LOADOUT" };

const LIST = "/dashboard/shop/expeditions";

// Expeditions: guided missions a builder follows to learn a skill (plans/ROADMAP.md, Expeditions). What is under way on the
// builder's projects comes first, then one trail per track, left to right in the order they open (the catalog order). Ten
// missions need no search, filter or pages. The missions are a proposed fixture.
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

  // The old search, filter and page addresses go to the whole list, at the track they asked for.
  const raw = await searchParams;
  if (["q", "track", "status", "page"].some((key) => raw[key] !== undefined)) {
    const asked = [raw.track].flat()[0];
    const track = trackBySlug((asked ?? "").trim().toLowerCase());
    redirect(track ? `${LIST}#${trackSlug(track)}` : LIST);
  }

  const { progress, equipped } = await viewerExpeditions(viewer.id);
  const active = equipped.filter((row) => row.active);
  const underWay = active.flatMap((row) => {
    const mission = missionById(row.expeditionId);
    return mission && !isDone(mission, progress) ? [{ row, mission, next: nextAction(mission, progress) }] : [];
  });

  return (
    <>
      <PageHeader title="Expeditions" lead="Equip one on a project. Its approved hours move you through the steps." />
      <PageNote label="Sample preview">Mission details, rewards, and progress are examples, not live data.</PageNote>

      {underWay.length > 0 ? (
        <section className="ex-yours" aria-labelledby="yours-heading">
          <h2 id="yours-heading" className="ex-track-name">On your projects</h2>
          <ul className="ex-list">
            {underWay.map(({ row, mission, next }) => (
              <li className="ex-item ex-item-link" key={row.id} data-track={trackSlug(mission.track)}>
                <PixelSprite name={missionSprite(mission.id) ?? "wrench"} />
                <div className="ex-item-main">
                  <Link className="ex-item-name ex-stretch" href={`${LIST}/${mission.id}`}>{mission.name}</Link>
                  <p className="ex-item-line">
                    On {row.projectTitle}.{next.kind === "step" ? ` Next: ${next.title}` : ""}
                  </p>
                </div>
                <p className="ex-progress">
                  <StepMeter done={stepsDone(mission, progress)} total={mission.steps.length} />
                  <span className="ex-progress-text">{stepsLabel(mission, progress)}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {TRACKS.map((track) => {
        const slug = trackSlug(track);
        return (
          <section className="ex-track" key={track} id={slug} data-track={slug} aria-labelledby={`${slug}-heading`}>
            <h2 id={`${slug}-heading`} className="ex-track-name">{track}</h2>
            <ul className="ex-trail">
              {MISSIONS.filter((mission) => mission.track === track).map((mission) => (
                <li key={mission.id}>
                  <MissionCard mission={mission} status={missionStatus(mission, progress)} progress={progress} equippedOn={active.find((row) => row.expeditionId === mission.id)?.projectTitle} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
