// Journal media reads and writes. Server only. A deleted row (deletedAt set) is never returned. A photo that is uploaded but not saved
// with an entry yet (entryId null) is the owner's alone; the public readers only ask for photos that belong to an entry. An upload made
// while editing a saved entry stays unsaved too, marked with that entry (draftForEntryId), until Save attaches it.
//   photosByEntry(entryIds)  -> Record<entryId, MediaPhoto[]>   oldest first
//   coverOf(projectId)       -> { id, width, height } | null
//   pendingPhotos(projectId, entryId?) -> MediaPhoto[]           owner only: uploaded for that entry (or a new one), not saved yet
//   heldPhotosWhere(projectId, entryId)                          the rows that count towards one entry's (or a new entry's) limit
//   mediaUrl(id)             -> the address the file is served from
//   MediaPhoto.src           the CDN address, present only for a photo stored there (media-url.ts photoSrc)
import { NOT_ARCHIVED } from "./project-shelf";
import { db } from "./db";
import { DECIDED_ENTRY, journalOpen, KEPT_PHOTO_MESSAGE } from "./journal";
import { lockProjectJournal } from "./journal-lock";
import { photoRuleApplies } from "./journal-writer";
import { checkMediaWrite, LOCKED_MESSAGE } from "./media-limits";
import { removeImage, saveImage } from "./media-store";
import { cdnFileId } from "./media-url";
import type { ImageType, MediaKind } from "./uploads";
import type { ShipJournal } from "./ship-gate";

export type MediaPhoto = { id: string; entryId: string | null; alt: string; width: number; height: number; src?: string };

const PHOTO_FIELDS = { id: true, entryId: true, alt: true, width: true, height: true, path: true } as const;
// A stored path never leaves the server, except a CDN address, which is the photo's public address anyway.
const toPhoto = ({ path, ...photo }: MediaPhoto & { path?: string }): MediaPhoto => (path && cdnFileId(path) ? { ...photo, src: path } : photo);

export async function photosByEntry(entryIds: readonly string[]): Promise<Record<string, MediaPhoto[]>> {
  const out: Record<string, MediaPhoto[]> = {};
  if (entryIds.length === 0) return out;
  const rows = await db().journalMedia.findMany({
    where: { entryId: { in: [...entryIds] }, kind: "photo", deletedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: PHOTO_FIELDS,
  });
  for (const row of rows) (out[row.entryId ?? ""] ??= []).push(toPhoto(row));
  return out;
}

export async function coverOf(projectId: string): Promise<{ id: string; width: number; height: number } | null> {
  return db().journalMedia.findFirst({
    where: { projectId, kind: "cover", deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, width: true, height: true },
  });
}

// The newest live cover of each project, in one query (the Explore feed).
export async function coversOf(projectIds: readonly string[]): Promise<Record<string, { id: string; width: number; height: number }>> {
  if (projectIds.length === 0) return {};
  const rows = await db().journalMedia.findMany({
    where: { projectId: { in: [...projectIds] }, kind: "cover", deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, projectId: true, width: true, height: true },
  });
  return Object.fromEntries(rows.map(({ projectId, ...cover }) => [projectId, cover]));
}

export async function pendingPhotos(projectId: string, entryId: string | null = null): Promise<MediaPhoto[]> {
  const rows = await db().journalMedia.findMany({
    where: { projectId, entryId: null, draftForEntryId: entryId, kind: "photo", deletedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: PHOTO_FIELDS,
  });
  return rows.map(toPhoto);
}

export function heldPhotosWhere(projectId: string, entryId: string | null) {
  const held = { projectId, kind: "photo", deletedAt: null };
  return entryId === null ? { ...held, entryId: null, draftForEntryId: null } : { ...held, OR: [{ entryId }, { draftForEntryId: entryId }] };
}

type ShipJournalSource = { id: string; hours: number; body: string; createdAt: Date; keptMinutes?: number | null; lapseUrl?: string | null; status?: string };

export function toShipJournal(entry: ShipJournalSource, photoCount: number): ShipJournal {
  return {
    hours: entry.hours,
    body: entry.body,
    lapseUrl: entry.lapseUrl ?? null,
    photos: photoCount,
    photoRule: photoRuleApplies(entry.createdAt),
    keptMinutes: entry.keptMinutes,
    approved: entry.status === "approved",
  };
}

// Lapse URLs travel only on the private ship-check path; public journal reads use listJournal, which never selects them.
export async function shipJournals(entries: readonly ShipJournalSource[]): Promise<ShipJournal[]> {
  const ids = entries.map((entry) => entry.id);
  const [photos, lapseRows] = await Promise.all([
    photosByEntry(ids),
    ids.length === 0 ? Promise.resolve([]) : db().journalEntry.findMany({ where: { id: { in: ids } }, select: { id: true, lapseUrl: true } }),
  ]);
  const lapseByEntry = new Map(lapseRows.map((row) => [row.id, row.lapseUrl]));
  return entries.map((entry) => toShipJournal({ ...entry, lapseUrl: lapseByEntry.get(entry.id) ?? null }, photos[entry.id]?.length ?? 0));
}

// ---- Writes -----------------------------------------------------------------------------------------------------------------------
// The two mutations below own the races around journal media. Every check that decides whether a write is allowed is repeated inside
// one transaction, under a lock keyed on the project, so two concurrent uploads or an upload racing a ship see a committed state.
// Physical files are never deleted before the transaction commits, and a saved image is removed if its row cannot be written.
type Client = ReturnType<typeof db>;
export type MediaWriteDeps = { client: Client; save: typeof saveImage; remove: typeof removeImage };

export function mediaWriteDeps(overrides: Partial<MediaWriteDeps> = {}): MediaWriteDeps {
  // The defaults are lazy so a caller that supplies a client (a test) never needs DATABASE_URL.
  return {
    client: overrides.client ?? db(),
    save: overrides.save ?? saveImage,
    remove: overrides.remove ?? removeImage,
  };
}

export class MediaConflict extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "MediaConflict";
  }
}

export async function storeJournalMedia(
  image: { bytes: Buffer; type: ImageType; width: number; height: number },
  input: { projectId: string; entryId: string | null; kind: MediaKind },
  deps: MediaWriteDeps,
): Promise<{ id: string; width: number; height: number; src?: string }> {
  const { client, save, remove } = deps;
  const stored = await save(input.projectId, image.bytes, image.type, { hosted: input.kind === "photo" });
  let committed = false;
  let superseded: string[] = [];
  try {
    const row = await client.$transaction(async (tx) => {
      // Serialise every writer for this project: the cap and status checks below must see the rows the others committed.
      await lockProjectJournal(tx, input.projectId);
      const project = await tx.project.findFirst({ where: { id: input.projectId, ...NOT_ARCHIVED }, select: { status: true } });
      const live = await tx.journalMedia.count({ where: { projectId: input.projectId, deletedAt: null } });
      const held = await tx.journalMedia.count({ where: heldPhotosWhere(input.projectId, input.entryId) });
      const allowed = checkMediaWrite({ status: project?.status ?? "", live, held, kind: input.kind, entryId: input.entryId });
      if (!allowed.ok) throw new MediaConflict(allowed.status, allowed.message);

      const created = await tx.journalMedia.create({
        data: {
          projectId: input.projectId,
          // input.entryId is the entry the photo is for. It goes on that entry when the entry is saved, not before.
          draftForEntryId: input.entryId,
          kind: input.kind,
          path: stored,
          width: image.width,
          height: image.height,
          byteSize: image.bytes.length,
        },
        select: { id: true, width: true, height: true },
      });
      if (input.kind === "cover") {
        // The new cover and the deletion of the old ones are one transaction. Only their paths leave it, for removal after commit.
        const old = await tx.journalMedia.findMany({
          where: { projectId: input.projectId, kind: "cover", deletedAt: null, id: { not: created.id } },
          select: { id: true, path: true },
        });
        for (const item of old) await tx.journalMedia.update({ where: { id: item.id }, data: { deletedAt: new Date() } });
        superseded = old.map((item) => item.path);
      }
      return created;
    });
    committed = true;
    for (const path of superseded) await remove(path);
    return { id: row.id, width: row.width, height: row.height, ...(cdnFileId(stored) ? { src: stored } : {}) };
  } catch (error) {
    // The bytes are already on disk. If the database did not commit, undo them; otherwise they are the live file.
    if (!committed) await remove(stored).catch(() => {});
    throw error;
  }
}

export type MediaDeleteResult = { ok: true; projectId: string; path: string } | { ok: false; status: number; message: string };

export async function deleteJournalMedia(input: { id: string; viewerId: string }, deps: MediaWriteDeps): Promise<MediaDeleteResult> {
  const { client, remove } = deps;
  const row = await client.journalMedia.findFirst({
    where: { id: input.id, deletedAt: null, project: { ownerId: input.viewerId, ...NOT_ARCHIVED } },
    select: { id: true, path: true, projectId: true, project: { select: { status: true } } },
  });
  if (!row) return { ok: false, status: 404, message: "That file was not found." };
  if (!journalOpen(row.project.status)) return { ok: false, status: 409, message: LOCKED_MESSAGE };

  // Re-read the gates under the project's lock, immediately before the update: a ship may have landed since
  // the row was fetched. The file is removed only after the transaction has committed the deletion.
  const outcome = await client.$transaction(async (tx) => {
    await lockProjectJournal(tx, row.projectId);
    const project = await tx.project.findFirst({ where: { id: row.projectId, ...NOT_ARCHIVED }, select: { status: true } });
    if (!project || !journalOpen(project.status)) return { ok: false as const, status: 409, message: LOCKED_MESSAGE };
    const decided = await tx.journalMedia.findFirst({ where: { id: row.id, entry: DECIDED_ENTRY }, select: { id: true } });
    if (decided) return { ok: false as const, status: 409, message: KEPT_PHOTO_MESSAGE };
    await tx.journalMedia.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    return { ok: true as const };
  });
  if (!outcome.ok) return outcome;
  // The row is already gone for every reader; a file the store cannot delete just stays behind.
  await remove(row.path).catch(() => console.warn("journal.media_cleanup_failed"));
  return { ok: true, projectId: row.projectId, path: row.path };
}
