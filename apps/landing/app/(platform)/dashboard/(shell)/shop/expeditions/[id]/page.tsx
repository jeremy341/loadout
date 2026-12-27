import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/_components/platform/expedition-missions.css";
import { CoverArt } from "@/app/_components/platform/CoverArt";
import { PageNote } from "@/app/_components/platform/PageNote";
import { EquipButton } from "@/app/_components/platform/expeditions/EquipButton";
import { CheckGlyph } from "@/app/_components/platform/expeditions/Flow";
import { missionSprite } from "@/app/_components/platform/expeditions/mission-art";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { db } from "@/lib/platform/db";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import {
  approvedHoursFromMinutes,
  canEquipExpedition,
  expeditionsSamplePreviewOn,
  hoursForStep,
  isDone,
  missionById,
  nextAction,
  rewardLine,
  stepState,
  stepsLabel,
} from "@/lib/platform/expeditions";
import { journalOpen } from "@/lib/platform/journal";
import { normalizeStatus } from "@/lib/platform/profile";
import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import { requireViewer } from "@/lib/platform/session";
import { trackSlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Expedition - LOADOUT" };

// One expedition: its picture and name, the one thing to do now (equip it on a project, work on that project, or finish what
// comes before), then the route: each step with the approved hours that count it, and sending it in at the end. Expeditions
// are LOADOUT's version of Pixl's Trials (plans/ROADMAP.md). An unknown id is a plain 404.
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
  const next = nextAction(mission, progress);
  const done = isDone(mission, progress);
  const active = equipped.filter((row) => row.active);
  const on = active.find((row) => row.expeditionId === mission.id);

  const owned = await db().project.findMany({ where: { ownerId: viewer.id, track: mission.track, ...NOT_ARCHIVED }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, ownerId: true, track: true, status: true } });
  const onProject = on ? owned.find((project) => project.id === on.projectId) : undefined;
  const canWrite = onProject ? journalOpen(normalizeStatus(onProject.status)) : false;
  // Projects that can take it come first; the others say why they can't.
  const choices = owned
    .map((project) => {
      const verdict = canEquipExpedition({
        viewerId: viewer.id,
        project,
        mission,
        progress,
        onProject: active.filter((row) => row.projectId === project.id).map((row) => row.expeditionId),
        elsewhere: active.filter((row) => row.projectId !== project.id).map((row) => row.expeditionId),
      });
      return { id: project.id, title: project.title, reason: verdict.ok ? "" : verdict.reason };
    })
    .sort((a, b) => Number(Boolean(a.reason)) - Number(Boolean(b.reason)));
  const onlyOne = choices.filter((choice) => !choice.reason).length === 1;

  return (
    <>
      <Link className="pf-back" href="/dashboard/shop/expeditions">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Expeditions
      </Link>
      <PageNote label="Sample preview">Mission details, rewards, and progress are examples, not live data.</PageNote>

      <div className="ex-hero" data-track={trackSlug(mission.track)}>
        <div className="ex-hero-art pf-paper">
          <span className="ex-art">
            <CoverArt track={mission.track} title={mission.name} initial="" sprite={missionSprite(mission.id)} />
          </span>
        </div>
        <header className="ex-hero-main">
          <p className="ex-tag">{mission.track}</p>
          <h1 className="pf-z-title" data-long={mission.name.length > 40 ? "" : undefined}>{mission.name}</h1>
          <p className="ex-lead">{mission.summary}</p>
          <p className="ex-reward">
            {mission.reward.ore !== undefined ? <Image className="pf-ore-icon ex-ore" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized /> : null}
            Draft reward: {rewardLine(mission.reward)}. <span>Not confirmed by the owner yet.</span>
          </p>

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
        </header>
      </div>

      <section className="ex-route" aria-labelledby="steps-heading">
        <div className="ex-route-head">
          <h2 id="steps-heading" className="ex-track-name">Steps</h2>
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
    </>
  );
}
