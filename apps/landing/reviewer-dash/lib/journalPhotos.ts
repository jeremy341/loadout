import { db } from "@/lib/platform/db";
import { cdnFileId, mediaUrl } from "@/lib/platform/media-url";

// The photos on a ship's journal entries, keyed by the entry number the desk shows. Saved, undeleted photos only: an upload that is
// not on an entry yet is the builder's alone. A photo placed in the text is left out: the desk already draws it there.
export type JournalPhoto = { id: string; alt: string; width: number; height: number };

export const onShipEntry = (projectSeq: number) => ({ kind: "photo", deletedAt: null, entryId: { not: null }, project: { seq: projectSeq } });

export async function journalPhotos(projectSeq: number): Promise<Record<number, JournalPhoto[]>> {
  const rows = await db().journalMedia.findMany({
    where: onShipEntry(projectSeq),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, alt: true, width: true, height: true, path: true, entry: { select: { seq: true, body: true } } },
  });
  const out: Record<number, JournalPhoto[]> = {};
  for (const { entry, path, ...photo } of rows) {
    const src = path && cdnFileId(path) ? path : mediaUrl(photo.id);
    if (entry && !entry.body.includes(`](${src})`)) (out[entry.seq] ??= []).push(photo);
  }
  return out;
}
