import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JournalEntryView } from "@/app/_components/platform/JournalEntryView";
import { publicProjectWhere } from "@/app/_components/platform/PublicProject";
import { db } from "@/lib/platform/db";
import { listJournal } from "@/lib/platform/journal-data";
import { previewEntry } from "@/lib/platform/journal-writer";
import { photosByEntry } from "@/lib/platform/media-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Journal entry - LOADOUT" };

// One journal entry of a public project, read only: what a card on the public project page opens. The same visibility rule as
// the project page.
export default async function ExploreEntryPage({ params }: Readonly<{ params: Promise<{ id: string; entryId: string }> }>) {
  const viewer = await requireViewer();
  const { id, entryId } = await params;
  const project = await db().project.findFirst({ where: publicProjectWhere(id, viewer.id), select: { id: true, title: true, owner: { select: { handle: true } } } });
  if (!project) notFound();
  const entry = (await listJournal(project.id)).find((row) => row.id === entryId);
  if (!entry) notFound();
  const photos = await photosByEntry([entry.id]);

  return (
    <JournalEntryView
      back={{ href: `/dashboard/explore/${project.id}`, title: project.title }}
      entry={previewEntry({ title: entry.title, body: entry.body, hours: entry.hours, date: entry.createdAt, photos: photos[entry.id] ?? [], approvedMinutes: entry.status === "approved" ? entry.keptMinutes : null })}
      handle={project.owner.handle}
      edited={entry.editedAt !== null}
    />
  );
}
