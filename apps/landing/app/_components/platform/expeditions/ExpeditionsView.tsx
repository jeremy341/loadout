import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import type { EquippedView } from "@/lib/platform/expedition-data";
import { isDone, missionById, missionStatus, MISSIONS, nextAction, stepsDone, stepsLabel, type Progress } from "@/lib/platform/expeditions";
import { TRACKS } from "@/lib/platform/progress";
import { trackSlug } from "@/lib/platform/tracks";
import { SectionLine } from "../SectionLine";
import { PageNote } from "../PageNote";
import { PixelSprite } from "../PixelSprite";
import "../expedition-missions.css";
import "../records.css";
import { missionSprite } from "./mission-art";
import { MissionCard } from "./MissionCard";
import { StepMeter } from "./StepMeter";

// What the pages need to know about an expedition that is on one of the builder's projects now.
export type ActiveExpedition = Pick<EquippedView, "id" | "expeditionId" | "projectId" | "projectTitle" | "approvedMinutes">;

// The list as plain props: what is under way on the builder's projects, then one row of cards for each track in the order they open.
export function ExpeditionsView({ progress, active }: Readonly<{ progress: Progress; active: readonly ActiveExpedition[] }>) {
  const underWay = active.flatMap((row) => {
    const mission = missionById(row.expeditionId);
    return mission && !isDone(mission, progress) ? [{ row, mission, next: nextAction(mission, progress) }] : [];
  });

  return (
    <>
      <PageHeader art="hero-left" title="Expeditions" lead="Equip one on a project. Approved hours complete its steps." />
      <PageNote label="Sample preview">Mission details, rewards, and progress are examples, not live data.</PageNote>

      {underWay.length > 0 ? (
        <section className="ex-track" aria-labelledby="yours-heading">
          <SectionLine id="yours-heading" title="On your projects" count={<>{underWay.length}<span className="pf-sr"> in all</span></>} />
          <ul className="ex-list pf-rec-list pf-plate">
            {underWay.map(({ row, mission, next }) => (
              <li className="ex-item ex-item-link" key={row.id} data-track={trackSlug(mission.track)}>
                <PixelSprite name={missionSprite(mission.id) ?? "wrench"} />
                <div className="ex-item-main">
                  <Link className="ex-item-name ex-stretch" href={`/dashboard/shop/expeditions/${mission.id}`}>{mission.name}</Link>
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
        const missions = MISSIONS.filter((mission) => mission.track === track);
        return (
          <section className="ex-track" key={track} id={slug} data-track={slug} aria-labelledby={`${slug}-heading`}>
            <SectionLine id={`${slug}-heading`} title={track} count={<>{missions.length}<span className="pf-sr"> in all</span></>} />
            <ul className="ex-trail">
              {missions.map((mission) => (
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
