import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { nextAction, stepsDone, stepsLabel, type Mission, type MissionStatus, type Progress } from "@/lib/platform/expeditions";
import { trackSlug } from "@/lib/platform/tracks";
import { CoverArt } from "../CoverArt";
import { missionSprite } from "./mission-art";
import { missionStatusKey } from "./mission-status";
import { StepMeter } from "./StepMeter";

// One expedition in its track's row: the track's picture, the name (the one link, which covers the card), one line, where the builder
// stands and how long it is. Level, draft reward and steps are on its own page.
export function MissionCard({ mission, status, progress, equippedOn }: Readonly<{ mission: Mission; status: MissionStatus; progress: Progress; equippedOn?: string }>) {
  const next = nextAction(mission, progress);
  return (
    <article className="ex-card pf-plate pf-plate-open" data-track={trackSlug(mission.track)} data-state={status}>
      <span className="ex-art">
        <CoverArt track={mission.track} title={mission.name} initial="" sprite={missionSprite(mission.id)} />
      </span>
      <h3 className="ex-card-name">
        <Link className="ex-stretch" href={`/dashboard/shop/expeditions/${mission.id}`}>
          {mission.name}
        </Link>
      </h3>
      <p className="ex-card-line">{mission.summary}</p>
      <div className="ex-card-foot">
        <p className="ex-card-state">
          <Status status={missionStatusKey(status, Boolean(equippedOn))} />
          {next.kind === "locked" ? <span>After {next.blockers.map((blocker) => blocker.name).join(" and ")}</span> : null}
          {equippedOn && status !== "done" ? <span>On {equippedOn}</span> : null}
        </p>
        {next.kind === "step" && next.started ? (
          <p className="ex-progress">
            <StepMeter done={stepsDone(mission, progress)} total={mission.steps.length} />
            <span className="ex-progress-text">{stepsLabel(mission, progress)}</span>
          </p>
        ) : null}
        <p className="ex-card-facts">
          About {mission.hours} H, {mission.steps.length} steps
        </p>
      </div>
    </article>
  );
}
