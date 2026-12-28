import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteJournalEntry } from "@/app/_components/platform/DeleteJournalEntry";
import { JournalEntryCard } from "@/app/_components/platform/JournalEntryCard";
import { Button } from "@/components/ui/Button";
import "@/app/_components/platform/project-page.css";
import "@/app/_components/platform/project-show.css";
import { db } from "@/lib/platform/db";
import { journalOpen } from "@/lib/platform/journal";
import { listJournal } from "@/lib/platform/journal-data";
import { previewEntry } from "@/lib/platform/journal-writer";
import { photosByEntry } from "@/lib/platform/media-data";
import { normalizeStatus } from "@/lib/platform/profile";
import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Journal entry - LOADOUT" };

// One journal entry on its own page (.ulpi/design/platform-layout-home-project-shop.md). Owner only, like the project page it
// comes from.
export default async function JournalEntryPage({ params }: Readonly<{ params: Promise<{ id: string; entryId: string }> }>) {
  const viewer = await requireViewer();
  const { id, entryId } = await params;
  const project = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED }, include: { owner: { select: { handle: true } } } });
  if (!project) notFound();
  const entry = (await listJournal(project.id)).find((row) => row.id === entryId);
  if (!entry) notFound();

  const photos = await photosByEntry([entry.id]);
  const open = journalOpen(normalizeStatus(project.status));
  const base = `/dashboard/projects/${project.id}`;

  return (
    <div className="pf-column pf-entry-page">
      <Link className="pf-back" href={base}>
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
          arrivalEntryId={entry.id}
        >
          {open ? (
            <div className="pf-spp-entry-actions">
              <Button variant="ghost" href={`${base}/journal/${entry.id}/edit`} aria-label={`Edit entry ${entry.title}`}>
                Edit
              </Button>
              {entry.status === "approved" ? null : <DeleteJournalEntry id={entry.id} title={entry.title} after={base} />}
            </div>
          ) : null}
        </JournalEntryCard>
      </div>
    </div>
  );
}
