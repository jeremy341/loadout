import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JournalEntryCard } from "@/app/_components/platform/JournalEntryCard";
import { publicProjectWhere } from "@/app/_components/platform/PublicProject";
import { db } from "@/lib/platform/db";
import { listJournal } from "@/lib/platform/journal-data";
import { previewEntry } from "@/lib/platform/journal-writer";
import { photosByEntry } from "@/lib/platform/media-data";
import { requireViewer } from "@/lib/platform/session";
import "@/app/_components/platform/project-page.css";
import "@/app/_components/platform/project-show.css";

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
    <div className="pf-column pf-entry-page">
      <Link className="pf-back" href={`/dashboard/explore/${project.id}`}>
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to {project.title}
      </Link>
      <h1 className="pf-sr">{entry.title}</h1>
      <div data-testid="journal-entry-full">
        <JournalEntryCard
          entry={previewEntry({ title: entry.title, body: entry.body, hours: entry.hours, date: entry.createdAt, photos: photos[entry.id] ?? [] })}
          handle={project.owner.handle}
          titleId={`entry-${entry.id}`}
          edited={entry.editedAt !== null}
        />
      </div>
    </div>
  );
}
