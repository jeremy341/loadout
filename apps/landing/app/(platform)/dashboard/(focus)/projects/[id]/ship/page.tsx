import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShipPanel } from "@/app/_components/platform/ShipPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { db } from "@/lib/platform/db";
import { eligibilityRefusal } from "@/lib/platform/eligibility-gate";
import { listJournal } from "@/lib/platform/journal-data";
import { shipJournals } from "@/lib/platform/media-data";
import { pendingTracked, trackedShipJournals } from "@/lib/platform/tracked-time";
import { normalizeStatus } from "@/lib/platform/profile";
import { NOT_SUBMITTABLE_STATUSES } from "@/lib/platform/project-status";
import { shipSources } from "@/lib/platform/ship-sources";
import { requireViewer } from "@/lib/platform/session";
import { checkShip, firstTriggerBlocker, needsChangeNote, shipsAgain } from "@/lib/platform/ship-gate";
import { submissionDeadline, takeBackIsFinal } from "@/lib/platform/submission-deadline";
import { AI_USE_CATEGORIES, type AiUseCategory } from "@/lib/platform/project-record";
import { uploadsEnabled } from "@/lib/platform/uploads";

export const metadata: Metadata = { title: "Ship - LOADOUT" };

// Shipping a project, as a focus task (brief .ulpi/design/focus-and-sign-in.md): a way back, the checklist, one primary action, then a
// review step before anything is sent. The rules are the project page's own (checkShip); only where they are shown moved. Only the
// owner can open it; any other id is a plain 404.
export default async function ShipPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const project = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED } });
  if (!project) notFound();

  // A rejected project is shipped again as a new submission, not as an update.
  const again = shipsAgain(project);
  const status = again ? "draft" : normalizeStatus(project.status);
  const [journals, tracked, refusal, sources] = await Promise.all([
    listJournal(project.id).then(shipJournals),
    pendingTracked(db(), project, new Date()),
    eligibilityRefusal(viewer),
    shipSources(project),
  ]);
  const ship = checkShip(project, [...journals, ...trackedShipJournals(tracked)], new Date(), {
    uploadsOn: uploadsEnabled(),
    eligibilityRefusal: refusal,
    priorApprovedMinutes: project.approvedMinutes,
    ...sources,
  });
  const knownAiUses = new Set<string>(AI_USE_CATEGORIES);
  const aiUseCategories = project.aiUseCategories.filter((value): value is AiUseCategory => knownAiUses.has(value));
  const back = `/dashboard/projects/${project.id}?tab=ship`;

  return (
    <div className="pf-ship-page">
      <Link className="pf-back" href={back}>
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to {project.title}
      </Link>
      <PageHeader title={!NOT_SUBMITTABLE_STATUSES.includes(status) ? "Submit for review" : "Ship status"} lead={project.title} />
      <ShipPanel
        projectId={project.id}
        projectTitle={project.title}
        track={project.track}
        capabilityStatement={project.capabilityStatement}
        aiUseCategories={aiUseCategories}
        aiEstimatedPercent={project.aiEstimatedPercent}
        aiGeneratedDescription={project.aiGeneratedDescription}
        doneHref={back}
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
    </div>
  );
}
