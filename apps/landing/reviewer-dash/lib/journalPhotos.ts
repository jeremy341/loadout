import { db } from "@/lib/platform/db";

// The photos on a ship's journal entries, keyed by the entry number the desk shows. Saved, undeleted photos only: an upload that is
// not on an entry yet is the builder's alone.
export type JournalPhoto = { id: string; alt: string; width: number; height: number };

export const onShipEntry = (projectSeq: number) => ({ kind: "photo", deletedAt: null, entryId: { not: null }, project: { seq: projectSeq } });

export async function journalPhotos(projectSeq: number): Promise<Record<number, JournalPhoto[]>> {
  const rows = await db().journalMedia.findMany({
    where: onShipEntry(projectSeq),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, alt: true, width: true, height: true, entry: { select: { seq: true } } },
  });
  const out: Record<number, JournalPhoto[]> = {};
  for (const { entry, ...photo } of rows) if (entry) (out[entry.seq] ??= []).push(photo);
  return out;
}
