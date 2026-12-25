import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/expedition-missions.css";
import { EquipExpedition, type EquipProject } from "@/app/_components/platform/expeditions/EquipExpedition";
import { CheckGlyph } from "@/app/_components/platform/expeditions/Flow";
import { missionStatusKey } from "@/app/_components/platform/expeditions/mission-status";
import { StepMeter } from "@/app/_components/platform/expeditions/StepMeter";
import { TrackIcon } from "@/app/_components/platform/TrackIcon";
import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Status } from "@/components/ui/Status";
import { db } from "@/lib/platform/db";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import {
  approvedHoursFromMinutes,
  expeditionsSamplePreviewOn,
  canEquipExpedition,
  hoursToFinish,
  isDone,
  missionById,
  missionStatus,
  rewardLine,
  stepState,
  stepsDone,
  stepsLabel,
  unmetPrerequisites,
} from "@/lib/platform/expeditions";
import { requireViewer } from "@/lib/platform/session";
import { trackSlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Expedition - LOADOUT" };

// One expedition: a header sheet, then the numbered steps with what it pays, what it needs first and what to send in beside them
// (below them on narrow screens), with a single Equip button. Expeditions are LOADOUT's version of Pixl's Trials (plans/ROADMAP.md): the
// approved hours of the project that has it equipped count toward the steps. An unknown id is a plain 404.
export default async function ExpeditionPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  if (!expeditionsSamplePreviewOn()) {
    return (
      <>
        <PageHeader title="Expeditions" />
        <EmptyState>Expeditions are not open yet.</EmptyState>
      </>
    );
  }
  const { id } = await params;
  const mission = missionById(id);
  if (!mission) notFound();

  const { progress, equipped } = await viewerExpeditions(viewer.id);
  const status = missionStatus(mission, progress);
  const done = isDone(mission, progress);
  const unmet = unmetPrerequisites(mission, progress);
  const on = equipped.find((row) => row.active && row.expeditionId === mission.id);
  const track = trackSlug(mission.track);
  const onHours = on ? approvedHoursFromMinutes(on.approvedMinutes) : 0;

  const owned = await db().project.findMany({ where: { ownerId: viewer.id, track: mission.track, ...NOT_ARCHIVED }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, ownerId: true, track: true } });
  const projects: EquipProject[] = owned.map((project) => {
    const verdict = canEquipExpedition({
      viewerId: viewer.id,
      project,
      mission,
      progress,
      onProject: equipped.filter((row) => row.active && row.projectId === project.id).map((row) => row.expeditionId),
      elsewhere: equipped.filter((row) => row.active && row.projectId !== project.id).map((row) => row.expeditionId),
    });
    return { id: project.id, title: project.title, reason: verdict.ok ? "" : verdict.reason };
  });

  return (
    <>
      <div className="pf-crumbs">
        <Link className="pf-back" href="/dashboard/shop/expeditions">
          <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
          </svg>
          Back to Expeditions
        </Link>
      </div>

      <Callout tone="info" title="Sample preview">
        <p>Mission details, rewards, and progress are examples, not live data.</p>
      </Callout>

      <header className="ex-head pf-paper" data-track={track}>
        <TrackIcon track={mission.track} large />
        <div className="ex-head-main">
          <p className="ex-head-top">
            <span className="ex-tag">{mission.track}</span>
            <Status className="ex-status" status={missionStatusKey(status, Boolean(on))} />
          </p>
          <h1 className="pf-z-title" data-long={mission.name.length > 40 ? "" : undefined}>{mission.name}</h1>
          <p className="ex-lead">{mission.summary}</p>
          <p className="ex-facts">
            {mission.difficulty}, <span className="ex-num">{mission.hours}</span> approved H, <span className="ex-num">{mission.steps.length}</span> steps
          </p>
          <div className="ex-equip-line">
            {done ? (
              <p>Finished{on ? <> on <Link href={`/dashboard/projects/${on.projectId}`}>{on.projectTitle}</Link></> : null}. It can&apos;t be equipped again.</p>
            ) : on ? (
              <p>
                Equipped on <Link href={`/dashboard/projects/${on.projectId}?tab=toolbelt`}>{on.projectTitle}</Link>. <span className="ex-num">{onHours}</span> of{" "}
                <span className="ex-num">{mission.hours}</span> approved H counted, {hoursToFinish(mission, onHours)} to go.
              </p>
            ) : unmet.length > 0 ? (
              <p>
                Finish{" "}
                {unmet.map((required, index) => {
                  const other = missionById(required);
                  return (
                    <span key={required}>
                      {index > 0 ? " and " : ""}
                      {other ? <Link href={`/dashboard/shop/expeditions/${other.id}`}>{other.name}</Link> : required}
                    </span>
                  );
                })}{" "}
                first.
              </p>
            ) : owned.length === 0 ? (
              <p>
                You have no {mission.track} project yet. <Link href="/dashboard/projects/new">Start one</Link> to equip this.
              </p>
            ) : (
              <EquipExpedition expeditionId={mission.id} name={mission.name} projects={projects} />
            )}
          </div>
        </div>
      </header>

      <div className="ex-columns">
        <section className="ex-steps-box pf-paper" aria-labelledby="steps-heading">
          <div className="ex-steps-head">
            <h2 id="steps-heading" className="pf-z-heading">Steps</h2>
            <span className="ex-progress">
              <StepMeter done={stepsDone(mission, progress)} total={mission.steps.length} />
              <span className="ex-progress-text">{stepsLabel(mission, progress)}</span>
            </span>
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
                  <p className="ex-step-detail">{step.detail}</p>
                </li>
              );
            })}
          </ol>
        </section>
        <div className="ex-terms-sheet pf-paper">
          <DataList className="ex-terms">
            <DataRow label="Reward">
              {mission.reward.ore !== undefined ? <Image className="pf-ore-icon ex-ore" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized /> : null}
              {rewardLine(mission.reward)}. <span className="ex-mut">A draft until the owner confirms it.</span>
            </DataRow>
            <DataRow label="Needs first">
                {mission.prerequisites.length === 0
                  ? "Nothing. You can start at any time."
                  : mission.prerequisites.map((required, index) => {
                      const other = missionById(required);
                      return (
                        <span key={required}>
                          {index > 0 ? ", " : ""}
                          {other ? <Link href={`/dashboard/shop/expeditions/${other.id}`}>{other.name}</Link> : required}
                          {other && isDone(other, progress) ? <span className="ex-mut"> (done)</span> : null}
                        </span>
                      );
                    })}
            </DataRow>
            <DataRow label="Send in">
                <ul className="ex-plain">
                  {mission.submission.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <span className="ex-mut">Submitting opens with the Expeditions release.</span>
            </DataRow>
          </DataList>
        </div>
      </div>
    </>
  );
}
