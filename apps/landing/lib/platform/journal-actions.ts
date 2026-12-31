"use server";

// Server actions for the project journal. Same shape as profile-actions.ts: (previous state, FormData) -> FormState.
// A signed in, active builder is required. The owner check is part of every query. Hours are self-reported and stay "logged":
// nothing here approves hours or touches the Ore ledger. Approval is a review action.
// Form fields:
//   addJournalEntry     projectId, title, body, hours, photos (JSON [{id, alt}], optional), lapseUrl (Hardware only, optional)
//   updateJournalEntry  entryId, title, body, hours, photos, lapseUrl
// Photos are uploaded first (app/api/journal-media); saving the entry they were added to attaches them and stores their alt text.
// On an update the photos list is the whole truth: a photo the entry held that is not in the list is removed. On an entry a reviewer
// decided (journal.ts DECIDED_ENTRY) such a save is refused instead, as the delete route refuses it: those photos stay.
//   deleteJournalEntry  entryId
// An entry can be edited or deleted while the project is open, reviewed or not. An approved entry keeps its hours and cannot be
// deleted, so the same work cannot be paid twice. A decided entry keeps its photos through an edit; new ones can be added.
// Every write checks that the project is still open and makes its change under the project's journal lock (journal-lock.ts), so a
// ship that submits the project at the same moment either sees this change or refuses it.
import { NOT_ARCHIVED } from "./project-shelf";
import { revalidatePath } from "next/cache";
import type { FormState } from "./actions";
import { db } from "./db";
import { admissionRefusal } from "./eligibility-gate";
import { checkJournalBody, checkJournalHours, checkJournalText, checkJournalTitle, DECIDED_ENTRY, journalOpen, KEPT_PHOTO_MESSAGE } from "./journal";
import { checkPhotoAlt, MAX_PHOTOS_PER_ENTRY } from "./journal-writer";
import { lockProjectJournal } from "./journal-lock";
import { checkLapseUrl, validateLapseUrl } from "./lapse";
import { removeImage } from "./media-store";
import { requireViewer, requireSandboxViewer, requireWritableViewer } from "./session";
import type { Prisma } from "../generated/prisma/client";

// A saved add or update also names the stored entry, so the project page can mark that one card.
export type JournalFormState = FormState & { entryId?: string; lapseVerified?: boolean };
export type LapseJournalLink = { id: string; title: string; lapseUrl: string | null; verified: boolean | null; editable: boolean };
export type LapseJournalList = { ok: true; open: boolean; entries: LapseJournalLink[] } | { ok: false; message: string };
export type JournalLapseFormState = FormState & { entryId?: string; savedUrl?: string | null; verified?: boolean };

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");
const error = (message: string, field?: string): FormState => ({ status: "error", message, field });
const NOT_FOUND = "That project was not found.";
const ENTRY_NOT_FOUND = "That entry was not found.";
const LOCKED = "This project is submitted, so its journal can't change. If a reviewer asks for changes, it opens again.";

function refresh(projectId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath(`/dashboard/projects/${projectId}/ship`);
}

type PhotoInput = { id: string; alt: string };
type Parsed<T> = { ok: true; value: T } | { ok: false; message: string; field?: string };

// The photos field: a JSON list of { id, alt }. Every alt is required. Empty or missing means no photos.
function parsePhotos(raw: FormDataEntryValue | null): Parsed<PhotoInput[]> {
  const textValue = typeof raw === "string" ? raw.trim() : "";
  if (!textValue) return { ok: true, value: [] };
  let list: unknown;
  try {
    list = JSON.parse(textValue);
  } catch {
    return { ok: false, message: "The photos could not be read. Reload the page and try again." };
  }
  if (!Array.isArray(list) || list.length > MAX_PHOTOS_PER_ENTRY) return { ok: false, message: `One entry holds up to ${MAX_PHOTOS_PER_ENTRY} photos.` };
  const out: PhotoInput[] = [];
  for (const item of list) {
    const id = typeof item?.id === "string" ? item.id : "";
    const alt = checkPhotoAlt(item?.alt);
    if (!id) return { ok: false, message: "The photos could not be read. Reload the page and try again." };
    if (!alt.ok) return { ok: false, message: alt.message, field: `alt-${id}` };
    out.push({ id, alt: alt.value });
  }
  return { ok: true, value: out };
}

function verifiedLapseLink(url: string | null): boolean | undefined {
  if (!url) return undefined;
  const checked = validateLapseUrl(url);
  return checked.ok ? checked.verified : undefined;
}

export async function listJournalLapseEntries(projectId: string): Promise<LapseJournalList> {
  const viewer = await requireViewer();
  const project = await db().project.findFirst({
    where: { id: projectId, ownerId: viewer.id, track: "Hardware" },
    select: { status: true },
  });
  if (!project) return { ok: false, message: "That Hardware project was not found." };
  const open = journalOpen(project.status);
  const entries = await db().journalEntry.findMany({
    where: { projectId, authorId: viewer.id, tracked: false, project: { ownerId: viewer.id, track: "Hardware", ...NOT_ARCHIVED } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, title: true, lapseUrl: true },
  });
  return {
    ok: true,
    open,
    entries: entries.map((entry) => {
      const link = entry.lapseUrl ? validateLapseUrl(entry.lapseUrl) : null;
      return {
        id: entry.id,
        title: entry.title,
        lapseUrl: link?.ok ? link.value : null,
        verified: link?.ok ? link.verified : null,
        editable: open,
      };
    }),
  };
}

export async function setJournalLapseUrl(_prev: JournalLapseFormState, formData: FormData): Promise<JournalLapseFormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const projectId = text(formData.get("projectId"));
  const entryId = text(formData.get("entryId"));
  const remove = text(formData.get("remove")) === "true";
  if (!projectId || !entryId) return error("Choose a journal entry first.");
  const lapse = remove ? { ok: true as const, value: null, verified: false } : validateLapseUrl(formData.get("lapseUrl"));
  if (!lapse.ok) return error(lapse.message, "lapseUrl");

  const saved = await db().$transaction(async (tx) => {
    await lockProjectJournal(tx, projectId);
    const entry = await tx.journalEntry.findFirst({
      where: { id: entryId, projectId, authorId: viewer.id, tracked: false, project: { ownerId: viewer.id, track: "Hardware", ...NOT_ARCHIVED } },
      select: { id: true, projectId: true, project: { select: { status: true } } },
    });
    if (!entry) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    if (!journalOpen(entry.project.status)) return { ok: false as const, state: error(LOCKED) };
    const updated = await tx.journalEntry.updateMany({
      where: { id: entry.id, projectId: entry.projectId, authorId: viewer.id },
      data: { lapseUrl: lapse.value },
    });
    if (updated.count === 0) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    return { ok: true as const, projectId: entry.projectId, entryId: entry.id };
  });
  if (!saved.ok) return saved.state;
  refresh(saved.projectId);
  return {
    status: "saved",
    message: remove ? "Lapse recording removed." : "Lapse recording saved.",
    href: `/dashboard/projects/${saved.projectId}`,
    entryId: saved.entryId,
    savedUrl: lapse.value,
    verified: lapse.verified,
  };
}

// Attach the listed photos to the entry and store their alt text. Only the project's own live photos that are already on this entry, or
// were uploaded for it: draftFor is the entry's id, or null for an entry being added.
async function attachPhotos(tx: Prisma.TransactionClient, projectId: string, entryId: string, draftFor: string | null, photos: PhotoInput[]) {
  for (const photo of photos) {
    await tx.journalMedia.updateMany({
      where: { id: photo.id, projectId, kind: "photo", deletedAt: null, OR: [{ entryId: null, draftForEntryId: draftFor }, { entryId }] },
      data: { entryId, draftForEntryId: null, alt: photo.alt },
    });
  }
}

// Soft-deletes the live photos on the entry that are not in keepIds. Returns their paths: the files are removed once the write has committed.
async function dropOmittedPhotos(tx: Prisma.TransactionClient, entryId: string, keepIds: string[]): Promise<string[]> {
  const omitted = await tx.journalMedia.findMany({
    where: { entryId, kind: "photo", deletedAt: null, id: { notIn: keepIds } },
    select: { id: true, path: true },
  });
  if (omitted.length === 0) return [];
  await tx.journalMedia.updateMany({ where: { id: { in: omitted.map((row) => row.id) } }, data: { deletedAt: new Date() } });
  return omitted.map((row) => row.path);
}

// Best effort: a file that cannot be removed leaves an orphan, and the database no longer points at it.
async function removeFiles(paths: string[]): Promise<void> {
  for (const path of paths) await removeImage(path).catch(() => console.warn("journal.media_cleanup_failed"));
}

// The project an entry belongs to, for the owner. Used only to choose which journal lock to take; the entry itself is checked under it.
async function ownedEntryProject(entryId: string, viewerId: string): Promise<string | null> {
  const entry = await db().journalEntry.findFirst({
    where: { id: entryId, authorId: viewerId, tracked: false, project: { ownerId: viewerId } },
    select: { projectId: true },
  });
  return entry?.projectId ?? null;
}

export async function addJournalEntry(_prev: JournalFormState, formData: FormData): Promise<JournalFormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const projectId = text(formData.get("projectId"));
  const title = checkJournalTitle(formData.get("title"));
  if (!title.ok) return error(title.message, "title");
  const body = checkJournalBody(formData.get("body"));
  if (!body.ok) return error(body.message, "body");
  const hours = checkJournalHours(formData.get("hours"));
  if (!hours.ok) return error(hours.message, "hours");
  const written = checkJournalText(body.value, hours.value);
  if (!written.ok) return error(written.message, "body");
  const photos = parsePhotos(formData.get("photos"));
  if (!photos.ok) return error(photos.message, photos.field);
  const lapse = checkLapseUrl(formData.get("lapseUrl"));
  if (!lapse.ok) return error(lapse.message, "lapseUrl");

  const created = await db().$transaction(async (tx) => {
    await lockProjectJournal(tx, projectId);
    const project = await tx.project.findFirst({ where: { id: projectId, ownerId: viewer.id, ...NOT_ARCHIVED }, select: { id: true, status: true, track: true } });
    if (!project) return { ok: false as const, state: error(NOT_FOUND) };
    if (!journalOpen(project.status)) return { ok: false as const, state: error(LOCKED) };
    const entry = await tx.journalEntry.create({
      data: {
        projectId: project.id,
        authorId: viewer.id,
        title: title.value,
        body: body.value,
        hours: hours.value,
        lapseUrl: project.track === "Hardware" ? lapse.value : null,
      },
      select: { id: true },
    });
    await attachPhotos(tx, project.id, entry.id, null, photos.value);
    return { ok: true as const, projectId: project.id, entryId: entry.id };
  });
  if (!created.ok) return created.state;
  refresh(created.projectId);
  return {
    status: "saved",
    message: "Entry added. Any hours it logs count once a reviewer approves them.",
    href: `/dashboard/projects/${created.projectId}`,
    entryId: created.entryId,
    lapseVerified: verifiedLapseLink(lapse.value),
  };
}

export async function updateJournalEntry(_prev: JournalFormState, formData: FormData): Promise<JournalFormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const entryId = text(formData.get("entryId"));
  const title = checkJournalTitle(formData.get("title"));
  if (!title.ok) return error(title.message, "title");
  const body = checkJournalBody(formData.get("body"));
  if (!body.ok) return error(body.message, "body");
  const hours = checkJournalHours(formData.get("hours"));
  if (!hours.ok) return error(hours.message, "hours");
  const written = checkJournalText(body.value, hours.value);
  if (!written.ok) return error(written.message, "body");
  const photos = parsePhotos(formData.get("photos"));
  if (!photos.ok) return error(photos.message, photos.field);
  const lapse = checkLapseUrl(formData.get("lapseUrl"));
  if (!lapse.ok) return error(lapse.message, "lapseUrl");

  const projectId = await ownedEntryProject(entryId, viewer.id);
  if (!projectId) return error(ENTRY_NOT_FOUND);
  const saved = await db().$transaction(async (tx) => {
    await lockProjectJournal(tx, projectId);
    const entry = await tx.journalEntry.findFirst({
      where: { id: entryId, authorId: viewer.id, tracked: false, project: { ownerId: viewer.id, ...NOT_ARCHIVED } },
      select: { id: true, projectId: true, hours: true, status: true, project: { select: { status: true, track: true } } },
    });
    if (!entry) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    if (!journalOpen(entry.project.status)) return { ok: false as const, state: error(LOCKED) };
    // Approved hours are already paid, so they stay. The words and photos can still change.
    if (entry.status === "approved" && entry.hours !== hours.value) return { ok: false as const, state: error("These hours are already approved, so they can\'t change.", "hours") };
    // Asked before any write: a save that would take a photo off a decided entry changes nothing.
    if (formData.has("photos")) {
      const taken = await tx.journalMedia.count({ where: { entryId: entry.id, kind: "photo", deletedAt: null, id: { notIn: photos.value.map((photo) => photo.id) }, entry: DECIDED_ENTRY } });
      if (taken > 0) return { ok: false as const, state: error(KEPT_PHOTO_MESSAGE) };
    }
    const updated = await tx.journalEntry.updateMany({
      where: { id: entry.id, authorId: viewer.id },
      data: { title: title.value, body: body.value, hours: hours.value, lapseUrl: entry.project.track === "Hardware" ? lapse.value : null, editedAt: new Date() },
    });
    if (updated.count === 0) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    await attachPhotos(tx, entry.projectId, entry.id, entry.id, photos.value);
    // The edit is authoritative: a photo the entry held that the form no longer lists is removed (record kept, file deleted).
    const omitted = formData.has("photos") ? await dropOmittedPhotos(tx, entry.id, photos.value.map((photo) => photo.id)) : [];
    return { ok: true as const, projectId: entry.projectId, entryId: entry.id, omitted };
  });
  if (!saved.ok) return saved.state;
  await removeFiles(saved.omitted);
  refresh(saved.projectId);
  return {
    status: "saved",
    message: "Entry saved.",
    href: `/dashboard/projects/${saved.projectId}`,
    entryId: saved.entryId,
    lapseVerified: verifiedLapseLink(lapse.value),
  };
}

export async function deleteJournalEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return error(notAdmitted);
  const entryId = text(formData.get("entryId"));
  const projectId = await ownedEntryProject(entryId, viewer.id);
  if (!projectId) return error(ENTRY_NOT_FOUND);
  const removed = await db().$transaction(async (tx) => {
    await lockProjectJournal(tx, projectId);
    const entry = await tx.journalEntry.findFirst({
      where: { id: entryId, authorId: viewer.id, tracked: false, project: { ownerId: viewer.id, ...NOT_ARCHIVED } },
      select: { id: true, projectId: true, status: true, project: { select: { status: true } } },
    });
    if (!entry) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    if (!journalOpen(entry.project.status)) return { ok: false as const, state: error(LOCKED) };
    // An approved entry's hours stay in the project's paid total, so deleting it would let the same work be logged and paid again.
    if (entry.status === "approved") return { ok: false as const, state: error("This entry's hours are already approved, so it can\'t be deleted.") };
    // The rows go with the entry (cascade, and by hand for uploads never saved onto it); the files are removed after the deletion has committed.
    const files = await tx.journalMedia.findMany({ where: { OR: [{ entryId: entry.id }, { draftForEntryId: entry.id }], deletedAt: null }, select: { path: true } });
    const deleted = await tx.journalEntry.deleteMany({ where: { id: entry.id, authorId: viewer.id } });
    if (deleted.count === 0) return { ok: false as const, state: error(ENTRY_NOT_FOUND) };
    await tx.journalMedia.deleteMany({ where: { draftForEntryId: entry.id } });
    return { ok: true as const, projectId: entry.projectId, files: files.map((file) => file.path) };
  });
  if (!removed.ok) return removed.state;
  await removeFiles(removed.files);
  refresh(removed.projectId);
  return { status: "saved", message: "Entry deleted." };
}
