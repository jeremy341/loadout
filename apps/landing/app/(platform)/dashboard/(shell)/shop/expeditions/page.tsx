import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExpeditionsView } from "@/app/_components/platform/expeditions/ExpeditionsView";
import "@/app/_components/platform/records.css";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { viewerExpeditions } from "@/lib/platform/expedition-data";
import { expeditionsSamplePreviewOn } from "@/lib/platform/expeditions";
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
        <EmptyState className="pf-rec-empty">Expeditions are not open yet.</EmptyState>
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
  return <ExpeditionsView progress={progress} active={equipped.filter((row) => row.active)} />;
}
