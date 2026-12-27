import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { nextAction, stepState, stepsDone, stepsLabel, type Mission, type MissionStatus, type Progress } from "@/lib/platform/expeditions";
import { trackSlug } from "@/lib/platform/tracks";
import { TrackIcon } from "../TrackIcon";
import { missionStatusKey } from "./mission-status";
import { StepMeter } from "./StepMeter";

// One expedition in the list: a ruled row, or for the lead (the one under way) a paper sheet with its whole route of steps.
// The name is the one link and it covers the row. It says what the builder does next (the step, the expedition to finish
// first, or that it is finished), then the steps done with a meter, the level and the suggested hours. The state is a Status.
// There is no hover lift: the name is underlined and an arrow shows at the foot. The draft reward is on the expedition page.
export function MissionCard({ mission, status, progress, equippedOn, lead = false }: Readonly<{ mission: Mission; status: MissionStatus; progress: Progress; equippedOn?: string; lead?: boolean }>) {
  const next = nextAction(mission, progress);
  return (
    <article className={lead ? "ex-card pf-paper" : "ex-card"} data-track={trackSlug(mission.track)} data-state={status}>
      <p className="ex-card-top">
        <TrackIcon track={mission.track} large={lead} />
        <span className="ex-tag">{mission.track}</span>
        <Status className="ex-state" status={missionStatusKey(status, Boolean(equippedOn))} />
      </p>
      <h2 className="ex-card-name">
        <Link className="ex-stretch" href={`/dashboard/shop/expeditions/${mission.id}`}>
          {mission.name}
        </Link>
      </h2>
      <p className="ex-card-line">{mission.summary}</p>
      {lead ? (
        <ol className="ex-route" aria-label={`Steps of ${mission.name}`}>
          {mission.steps.map((step, index) => {
            const state = stepState(mission, progress, index);
            return (
              <li key={step.title} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                <span className="ex-route-number" aria-hidden="true">{index + 1}</span>
                <span>
                  {step.title}
                  {state === "done" ? <span className="pf-sr">, done</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
      <p className="ex-card-next">
        {next.kind === "step" ? (
          <>
            <span className="ex-label">{next.started ? `Next, step ${next.number}` : "Start with step 1"}</span>
            {next.title}
          </>
        ) : next.kind === "locked" ? (
          <>
            <span className="ex-label">Finish first</span>
            {next.blockers.map((blocker) => blocker.name).join(" and ")}
          </>
        ) : (
          <>
            <span className="ex-label">Finished</span>
            Every step is done
          </>
        )}
      </p>
      <div className="ex-card-foot">
        <div className="ex-progress">
          <StepMeter done={stepsDone(mission, progress)} total={mission.steps.length} />
          <span className="ex-progress-text">{stepsLabel(mission, progress)}</span>
        </div>
        <p className="ex-card-facts">
          {mission.difficulty}, about <span className="ex-num">{mission.hours}</span> H
          {equippedOn ? <span className="ex-card-on">On {equippedOn}</span> : null}
        </p>
        <span className="ex-go" aria-hidden="true">
          &rarr;
        </span>
      </div>
    </article>
  );
}
