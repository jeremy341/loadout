// What the journal writer page needs. Server only. The owner check is part of the query: any other id answers null (a 404).
//   loadWriter(viewerId, projectId, entryId?) -> WriterData | null
import { NOT_ARCHIVED } from "./project-shelf";
import { db } from "./db";
import { DECIDED_ENTRY, journalOpen } from "./journal";
import { photosByEntry, pendingPhotos, type MediaPhoto } from "./media-data";
import { normalizeStatus } from "./profile";

export type WriterData = {
  project: { id: string; title: string; track: string | null; status: string; rejected: boolean; handle: string | null };
  open: boolean;
  entry: { id: string; title: string; body: string; hours: number; lapseUrl: string | null; createdAt: Date; status: string } | null;
  photos: MediaPhoto[];
  // Saved photos on a decided entry: the writer offers no Remove for them.
  keptPhotoIds: string[];
};

export async function loadWriter(viewerId: string, projectId: string, entryId?: string): Promise<WriterData | null> {
  const project = await db().project.findFirst({
    where: { id: projectId, ownerId: viewerId, ...NOT_ARCHIVED },
    select: { id: true, title: true, track: true, status: true, rejectedAt: true, owner: { select: { handle: true } } },
  });
  if (!project) return null;
  const entry = entryId
    ? await db().journalEntry.findFirst({
        where: { id: entryId, projectId: project.id, authorId: viewerId, tracked: false },
        select: { id: true, title: true, body: true, hours: true, lapseUrl: true, createdAt: true, status: true },
      })
    : null;
  if (entryId && !entry) return null;
  // A saved entry shows its own photos and the uploads added to it that are not saved yet. Uploads waiting for a new entry belong
  // to the new-entry writer alone.
  const saved = entry ? ((await photosByEntry([entry.id]))[entry.id] ?? []) : [];
  const photos = [...saved, ...(await pendingPhotos(project.id, entry?.id ?? null))];
  const decided = entry ? await db().journalEntry.count({ where: { id: entry.id, ...DECIDED_ENTRY } }) : 0;
  return {
    project: { id: project.id, title: project.title, track: project.track, status: project.status, rejected: Boolean(project.rejectedAt), handle: project.owner.handle },
    open: journalOpen(normalizeStatus(project.status)),
    entry,
    photos,
    keptPhotoIds: decided > 0 ? saved.map((photo) => photo.id) : [],
  };
}
