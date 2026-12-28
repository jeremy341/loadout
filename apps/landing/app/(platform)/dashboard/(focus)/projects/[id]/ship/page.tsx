import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShipView } from "@/app/_components/platform/ShipView";
import { db } from "@/lib/platform/db";
import { eligibilityRefusal } from "@/lib/platform/eligibility-gate";
import { listJournal } from "@/lib/platform/journal-data";
import { coverOf, shipJournals } from "@/lib/platform/media-data";
import { pendingTracked, trackedShipJournals } from "@/lib/platform/tracked-time";
import { normalizeStatus } from "@/lib/platform/profile";
import { shipSources } from "@/lib/platform/ship-sources";
import { requireViewer } from "@/lib/platform/session";
import { checkShip, firstTriggerBlocker, needsChangeNote, shipsAgain } from "@/lib/platform/ship-gate";
import { shipEstimate, shipNewMinutes } from "@/lib/platform/ship-summary";
import { submissionDeadline, takeBackIsFinal } from "@/lib/platform/submission-deadline";
import { AI_USE_CATEGORIES, type AiUseCategory } from "@/lib/platform/project-record";
import { uploadsEnabled } from "@/lib/platform/uploads";

export const metadata: Metadata = { title: "Ship - LOADOUT" };

// Shipping a project, as a focus task (brief .ulpi/design/focus-and-sign-in.md). This page reads; ShipView draws. The rules are the
// project page's own (checkShip); only where they are shown moved. Only the owner can open it; any other id is a plain 404.
export default async function ShipPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const project = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED } });
  if (!project) notFound();

  // A rejected project is shipped again as a new submission, not as an update.
  const again = shipsAgain(project);
  const status = again ? "draft" : normalizeStatus(project.status);
  const [journals, tracked, refusal, sources, cover, teammates] = await Promise.all([
    listJournal(project.id).then(shipJournals),
    pendingTracked(db(), project, new Date()),
    eligibilityRefusal(viewer),
    shipSources(project),
    coverOf(project.id),
    db().projectCollaborator.count({ where: { projectId: project.id, status: "accepted" } }),
  ]);
  const work = [...journals, ...trackedShipJournals(tracked)];
  const ship = checkShip(project, work, new Date(), {
    uploadsOn: uploadsEnabled(),
    eligibilityRefusal: refusal,
    priorApprovedMinutes: project.approvedMinutes,
    ...sources,
  });
  const knownAiUses = new Set<string>(AI_USE_CATEGORIES);
  const aiUseCategories = project.aiUseCategories.filter((value): value is AiUseCategory => knownAiUses.has(value));

  return (
    <ShipView
      projectId={project.id}
      projectTitle={project.title}
      track={project.track}
      cover={cover}
      capabilityStatement={project.capabilityStatement}
      aiUseCategories={aiUseCategories}
      aiEstimatedPercent={project.aiEstimatedPercent}
      aiGeneratedDescription={project.aiGeneratedDescription}
      base={`/dashboard/projects/${project.id}`}
      repoUrl={project.repoUrl}
      estimate={shipEstimate(project.approvedMinutes, shipNewMinutes(work))}
      shared={teammates > 0}
      status={status}
      held={project.heldAt !== null}
      takeBackFinal={takeBackIsFinal(project, new Date(), submissionDeadline())}
      items={ship.items}
      triggerReason={firstTriggerBlocker(ship)?.message ?? null}
      needsNote={needsChangeNote(project)}
      reviewNote={project.reviewNote}
      reviewReason={project.reviewReason}
      approvedMinutes={project.approvedMinutes}
      isUpdate={!again && project.isUpdate}
    />
  );
}
