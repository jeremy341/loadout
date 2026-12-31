// Rules for the journal writer page (/dashboard/projects/[id]/journal/new and .../[entryId]/edit). Pure: no database, no framework.
//
// API:
//   photosNeeded(hours)            -> photos an entry should carry: max(1, ceil(hours / 4)), at most MAX_PHOTOS_PER_ENTRY
//   MAX_PHOTOS_PER_ENTRY           the most photos one entry can hold
//   splitHours(hours) / joinHours(h, m)   hours <-> whole hours and minutes
//   oreEstimate(hours)             -> Ore the entry would earn once approved (10 Ore per approved hour, rounded like the ledger)
//   oreEstimateLine(hours, owner)  -> "About 25 Ore once approved." for the owner, null for anyone else or for no hours
//   checkPhotoAlt(raw)             -> alt text rule: required, 200 characters at most
//   previewEntry(input)            -> the model both the Preview and the public timeline draw an entry from
//   photoAltText(fileName)         -> a first description for an uploaded photo, safe inside Markdown brackets
//   photoMarkdown(alt, src)        -> the image line placed in an entry's text
//   photosInText(body, photos)     -> [{ id, alt }] of the uploads the text shows: the writer saves exactly these
//   photosOutsideText(body, photos) -> the photos the text does not show
//   insertBlock(body, at, block)   -> body with the block on its own lines at that position, or at the end
//   bodyWithPhotos(body, photos)   -> body with the saved photos it does not show placed after the text
//   draftKey(projectId, entryId)   -> the sessionStorage key for the unsent text
import { formatHours, JOURNAL_HOURS_MAX, type Checked } from "./journal";
import { hoursToOre } from "./ledger";
import { photoSrc } from "./media-url";

// Lapse URL validation lives in lapse.ts, outside this client-safe writer module.

export const PHOTO_HOURS_PER_IMAGE = 4;
export const MAX_PHOTOS_PER_ENTRY = 6;
export const PHOTO_ALT_MAX = 200;

// Pixl asks one image for every 4 hours an entry logs, and at least one (journalImagesNeeded). LOADOUT's uploads hold at most
// MAX_PHOTOS_PER_ENTRY photos on one entry, so the rule stops there: a longer entry never asks for more photos than it can hold.
export function photosNeeded(hours: number): number {
  const capped = Math.min(Number.isFinite(hours) ? Math.max(0, hours) : 0, JOURNAL_HOURS_MAX);
  return Math.min(MAX_PHOTOS_PER_ENTRY, Math.max(1, Math.ceil(capped / PHOTO_HOURS_PER_IMAGE - 1e-9)));
}

export function splitHours(hours: number): { hours: number; minutes: number } {
  const total = Number.isFinite(hours) ? Math.max(0, Math.round(hours * 60)) : 0;
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

export function joinHours(hours: unknown, minutes: unknown): number {
  const h = Number(hours);
  const m = Number(minutes);
  return (Number.isFinite(h) ? Math.max(0, h) : 0) + (Number.isFinite(m) ? Math.max(0, m) : 0) / 60;
}

export function oreEstimate(hours: number): number {
  return hoursToOre(Number.isFinite(hours) ? Math.max(0, hours) : 0);
}

// Only the owner sees an Ore number for their own entry; a visitor never gets one (owner, 16 Nov 2026).
export function oreEstimateLine(hours: number, isOwner: boolean): string | null {
  if (!isOwner || !Number.isFinite(hours) || hours <= 0) return null;
  return `About ${oreEstimate(hours)} Ore once approved.`;
}

export function checkPhotoAlt(raw: unknown): Checked<string> {
  const alt = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (alt.length === 0) return { ok: false, message: "Describe the photo for people who can't see it." };
  if (alt.length > PHOTO_ALT_MAX) return { ok: false, message: `Keep the description under ${PHOTO_ALT_MAX} characters.` };
  return { ok: true, value: alt };
}

// A photo is placed in the text as Markdown, so the builder chooses where it sits (Stasis's session form). What the text shows is
// what the entry holds: the description in the brackets is the photo's description.
export const PHOTO_ALT_FALLBACK = "Photo for this entry";
const IMAGE_LINE = /!\[([^\]]*)\]\(\s*([^)\s]+)[^)]*\)/g;
const plainAlt = (value: string): string => value.replace(/[[\]()]/g, " ").replace(/\s+/g, " ").trim().slice(0, PHOTO_ALT_MAX);

export function photoAltText(fileName: string): string {
  return plainAlt(fileName.replace(/\.[A-Za-z0-9]+$/, "").replace(/[_-]+/g, " ")) || PHOTO_ALT_FALLBACK;
}

export const photoMarkdown = (alt: string, src: string): string => `![${plainAlt(alt) || PHOTO_ALT_FALLBACK}](${src})`;

const shownImages = (body: string): Map<string, string> => new Map(Array.from(body.matchAll(IMAGE_LINE), (match) => [match[2], match[1]]));

type PlacedPhoto = { id: string; alt: string; src?: string };

export function photosInText(body: string, photos: readonly PlacedPhoto[]): { id: string; alt: string }[] {
  const shown = shownImages(body);
  return photos.flatMap((photo) => {
    const alt = shown.get(photoSrc(photo));
    return alt === undefined ? [] : [{ id: photo.id, alt: plainAlt(alt) || photo.alt || PHOTO_ALT_FALLBACK }];
  });
}

export function photosOutsideText<T extends { id: string; src?: string }>(body: string, photos: readonly T[]): T[] {
  const shown = shownImages(body);
  return photos.filter((photo) => !shown.has(photoSrc(photo)));
}

export function insertBlock(body: string, at: number | null, block: string): string {
  const cut = at === null ? body.length : Math.min(Math.max(0, at), body.length);
  const before = body.slice(0, cut).replace(/\n+$/, "");
  const after = body.slice(cut).replace(/^\n+/, "");
  return [before, block, after].filter(Boolean).join("\n\n");
}

// An entry saved before photos could be placed lists them after its text, so the writer puts them there.
export function bodyWithPhotos(body: string, photos: readonly PlacedPhoto[]): string {
  const missing = photosOutsideText(body, photos);
  return missing.length === 0 ? body : insertBlock(body, null, missing.map((photo) => photoMarkdown(photo.alt, photoSrc(photo))).join("\n\n"));
}

export type PreviewPhoto = { id: string; alt: string; width: number; height: number; src?: string };
export type PreviewEntry = {
  title: string;
  hoursText: string;
  dateIso: string;
  body: string;
  empty: boolean;
  photos: PreviewPhoto[];
};

// The entry as a visitor reads it: title, date, hours, body, photos. The public timeline and the writer's Preview both build from
// this, so they cannot drift apart. No Ore and no Lapse link: those are never part of the public model.
export function previewEntry(input: { title: string; body: string; hours: number; date: Date; photos?: readonly PreviewPhoto[]; approvedMinutes?: number | null }): PreviewEntry {
  const title = input.title.replace(/\s+/g, " ").trim();
  const hours = Number.isFinite(input.hours) ? input.hours : 0;
  // A decided entry says what was approved, as Stasis's timeline does.
  const kept = typeof input.approvedMinutes === "number" ? Math.round((input.approvedMinutes / 60) * 100) / 100 : null;
  return {
    title: title || "Untitled entry",
    hoursText: kept === null ? `${formatHours(hours)} logged` : kept === hours ? `${formatHours(kept)} approved` : `${kept} of ${formatHours(hours)} approved`,
    dateIso: input.date.toISOString(),
    body: input.body,
    empty: input.body.trim().length === 0,
    photos: [...(input.photos ?? [])],
  };
}

export const draftKey = (projectId: string, entryId?: string | null): string => `loadout-journal-draft:${projectId}:${entryId ?? "new"}`;

// The photo rule covers entries created on or after this moment, so older entries are not suddenly short of photos. Set
// LOADOUT_PHOTO_RULE_FROM (an ISO date) to the day uploads go live. A missing or invalid cutoff covers every entry: when
// uploads are on, an unset configuration must not silently skip the photo check (fail closed). The gate ignores this value
// while uploads are off, so this only affects an uploads-on project.
export function photoRuleApplies(createdAt: Date, env: Record<string, string | undefined> = process.env): boolean {
  const from = Date.parse(env.LOADOUT_PHOTO_RULE_FROM ?? "");
  if (!Number.isFinite(from)) return true;
  return createdAt.getTime() >= from;
}
