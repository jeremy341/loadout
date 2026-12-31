import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { approvedHoursFromMinutes, hoursForStep, isDone, nextAction, rewardLine, stepsLabel, stepState, type Mission, type Progress } from "@/lib/platform/expeditions";
import { trackSlug } from "@/lib/platform/tracks";
import { BackLink } from "../BackLink";
import { CoverArt } from "../CoverArt";
import { PageNote } from "../PageNote";
import "../expedition-missions.css";
import "../records.css";
import { EquipButton } from "./EquipButton";
import type { ActiveExpedition } from "./ExpeditionsView";
import { CheckGlyph } from "./Flow";
import { missionSprite } from "./mission-art";

type Props = {
  mission: Mission;
  progress: Progress;
  // The project it is on now, and whether that project's journal is open.
  on?: ActiveExpedition;
  canWrite: boolean;
  // The builder's projects in this track, each with why it cannot take the expedition ("" when it can).
  choices: readonly { id: string; title: string; reason: string }[];
};

// The one thing to do now: equip it on a project, work on that project, or finish what comes before.
function NextMove({ mission, progress, on, canWrite, choices }: Readonly<Props>) {
  const next = nextAction(mission, progress);
  const done = isDone(mission, progress);
  const onlyOne = choices.filter((choice) => !choice.reason).length === 1;
  return (
    <div className="ex-now">
      {done ? (
        <p>
          Finished{on ? <> on <Link href={`/dashboard/projects/${on.projectId}`}>{on.projectTitle}</Link></> : null}. It can&apos;t be equipped again.
        </p>
      ) : on ? (
        <>
          <p>
            Equipped on <Link href={`/dashboard/projects/${on.projectId}?tab=toolbelt`}>{on.projectTitle}</Link>. {approvedHoursFromMinutes(on.approvedMinutes)} of {mission.hours} approved H counted.
          </p>
          <Button variant="primary" href={canWrite ? `/dashboard/projects/${on.projectId}/journal/new` : `/dashboard/projects/${on.projectId}`}>
            {canWrite ? "Write a journal entry" : "Open the project"}
          </Button>
        </>
      ) : next.kind === "locked" ? (
        <>
          <p>This one opens after you finish {next.blockers.map((blocker) => blocker.name).join(" and ")}.</p>
          <Button variant="primary" href={`/dashboard/shop/expeditions/${next.blockers[0]?.id}`}>
            Open {next.blockers[0]?.name}
          </Button>
        </>
      ) : choices.length === 0 ? (
        <>
          <p>You have no {mission.track} project yet. Start one, then equip this on it.</p>
          <Button variant="primary" href="/dashboard/projects/new">
            Start a project
          </Button>
        </>
      ) : (
        <>
          <h2 id="equip-heading" className="ex-now-title">Equip on a project</h2>
          <ul className="ex-picker" aria-labelledby="equip-heading">
            {choices.map((choice) => (
              <li className="ex-item" key={choice.id} data-off={choice.reason ? "true" : undefined}>
                <div className="ex-item-main">
                  <span className="ex-item-name">{choice.title}</span>
                  {choice.reason ? <p className="ex-item-line">{choice.reason}</p> : null}
                </div>
                {choice.reason ? null : <EquipButton projectId={choice.id} expeditionId={mission.id} primary={onlyOne} label={`Equip ${mission.name} on ${choice.title}`} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Route({ mission, progress }: Readonly<Pick<Props, "mission" | "progress">>) {
  return (
    <section className="ex-route pf-rec-plate pf-plate" aria-labelledby="steps-heading">
      <div className="ex-route-head">
        <h2 id="steps-heading" className="pf-z-heading">Steps</h2>
        <p className="ex-progress-text">{stepsLabel(mission, progress)}</p>
      </div>
      <ol className="ex-steps">
        {mission.steps.map((step, index) => {
          const state = stepState(mission, progress, index);
          return (
            <li className="ex-step" data-state={state} aria-current={state === "current" ? "step" : undefined} key={step.title}>
              <span className="ex-node" aria-hidden="true">
                {state === "done" ? <CheckGlyph /> : index + 1}
              </span>
              <p className="ex-step-title">
                {step.title}
                {state === "done" ? <span className="pf-sr">, done</span> : null}
                {state === "current" ? <span className="ex-step-flag">Next</span> : null}
              </p>
              <p className="ex-step-hours">at {hoursForStep(mission, index + 1)} approved H</p>
              <p className="ex-step-detail">{step.detail}</p>
            </li>
          );
        })}
        <li className="ex-send">
          <span className="ex-node" aria-hidden="true">
            &rarr;
          </span>
          <p className="ex-step-title">Send it in</p>
          <div className="ex-step-detail">
            <ul>
              {mission.submission.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p>Submitting opens with the Expeditions release.</p>
          </div>
        </li>
      </ol>
    </section>
  );
}

// One expedition: its name and line, the next move with the picture and the reward on the one torn sheet, and the route beside it: each
// step with the approved hours that count it, and sending it in at the end.
export function ExpeditionView(props: Readonly<Props>) {
  const { mission, progress } = props;
  return (
    <>
      <BackLink href="/dashboard/shop/expeditions">Back to Expeditions</BackLink>
      <PageHeader title={mission.name} lead={mission.summary} />
      <PageNote label="Sample preview">Mission details, rewards, and progress are examples, not live data.</PageNote>
      <div className="pf-rec-page" data-track={trackSlug(mission.track)}>
        <div className="pf-rec-side">
          <div className="ex-move pf-rec-plate pf-paper">
            <span className="ex-art">
              <CoverArt track={mission.track} title={mission.name} initial="" sprite={missionSprite(mission.id)} />
            </span>
            <p className="ex-tag">{mission.track}</p>
            <p className="ex-reward">
              {mission.reward.ore !== undefined ? <Image className="pf-ore-icon ex-ore" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized /> : null}
              Draft reward: {rewardLine(mission.reward)}. <span>Not confirmed by the owner yet.</span>
            </p>
            <NextMove {...props} />
          </div>
        </div>
        <div className="pf-rec-main">
          <Route mission={mission} progress={progress} />
        </div>
      </div>
    </>
  );
}
