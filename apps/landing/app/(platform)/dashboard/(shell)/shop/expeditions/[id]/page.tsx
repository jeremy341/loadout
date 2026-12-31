import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExpeditionView } from "@/app/_components/platform/expeditions/ExpeditionView";
import "@/app/_components/platform/records.css";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { db } from "@/lib/platform/db";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import { canEquipExpedition, expeditionsSamplePreviewOn, missionById } from "@/lib/platform/expeditions";
import { journalOpen } from "@/lib/platform/journal";
import { normalizeStatus } from "@/lib/platform/profile";
import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import { requireViewer } from "@/lib/platform/session";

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
        <EmptyState className="pf-rec-empty">Expeditions are not open yet.</EmptyState>
      </>
    );
  }
  const { id } = await params;
  const mission = missionById(id);
  if (!mission) notFound();

  const { progress, equipped } = await viewerExpeditions(viewer.id);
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

  return <ExpeditionView mission={mission} progress={progress} on={on} canWrite={canWrite} choices={choices} />;
}
