// Journal rules, the way Pixl's journals work (Pixl apps/server/src/routes/journalRules.ts and projects.ts). Pure: no database.
// A journal entry is an optional devlog: a builder may ship with no entries at all. An entry holds self-reported hours, and those
// hours are "logged", not approved: only a reviewer approves hours, and only approved hours earn Ore or levels.

import { isLocked } from "./ship";
import { MARKDOWN_IMAGE, visibleTextLength } from "./text-evidence";

export const JOURNAL_TITLE_MAX = 120;
// The writing is capped at BODY_MAX. A photo placed in the text is not writing, so its Markdown only counts towards the larger cap.
export const JOURNAL_BODY_MAX = 5000;
export const JOURNAL_BODY_RAW_MAX = 7000;
const PLACED_PHOTO = new RegExp(`\\n*${MARKDOWN_IMAGE.source}`, "g");
export const writingLength = (body: string): number => body.replace(PLACED_PHOTO, "").length;
// Hours are optional. 0 is a plain devlog entry; Pixl caps one entry at 100 hours and keeps two decimals.
export const JOURNAL_HOURS_MIN = 0;
export const JOURNAL_HOURS_MAX = 100;
// Over this many hours in a Hardware entry, show the project-level Lapse reminder.
export const LAPSE_ADVICE_OVER = 7;
export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

// The journal can change exactly while the project is not locked (isLocked in ship.ts: draft, logging, needs-changes).
export function journalOpen(projectStatus: string): boolean {
  return !isLocked(projectStatus);
}

// The title is optional, as in Pixl. An empty title is saved as an empty string.
export function checkJournalTitle(raw: unknown): Checked<string> {
  if (raw !== null && raw !== undefined && typeof raw !== "string") return { ok: false, message: "The title must be text." };
  const title = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (title.length > JOURNAL_TITLE_MAX) return { ok: false, message: `Keep the title under ${JOURNAL_TITLE_MAX} characters.` };
  return { ok: true, value: title };
}

export function wordCount(text: string): number {
  const words = text.trim().match(/\S+/g);
  return words ? words.length : 0;
}

export function checkJournalBody(raw: unknown): Checked<string> {
  const body = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
  if (body.length === 0) return { ok: false, message: "Write what you did in this entry." };
  if (writingLength(body) > JOURNAL_BODY_MAX || body.length > JOURNAL_BODY_RAW_MAX) return { ok: false, message: `Keep the entry under ${JOURNAL_BODY_MAX} characters.` };
  return { ok: true, value: body };
}

// Hours are optional: an empty field is 0. Otherwise 0 to 100, kept to two decimals (Pixl: Math.round(hours * 100) / 100).
// Accepts a number or a numeric string.
export function checkJournalHours(raw: unknown): Checked<number> {
  if (raw === null || raw === undefined) return { ok: true, value: 0 };
  // Only numbers and numeric strings are valid input. Without this guard, Number() coerces booleans (true -> 1) and
  // single-item arrays ([2.5] -> 2.5) into plausible-looking hours, which must never be accepted as a logged time.
  if (typeof raw !== "string" && typeof raw !== "number") return { ok: false, message: "Hours must be a number." };
  const text = typeof raw === "string" ? raw.trim() : raw;
  if (text === "") return { ok: true, value: 0 };
  const hours = typeof text === "number" ? text : Number(text);
  if (!Number.isFinite(hours)) return { ok: false, message: "Hours must be a number." };
  if (hours < JOURNAL_HOURS_MIN) return { ok: false, message: "Hours can't be below zero." };
  if (hours > JOURNAL_HOURS_MAX) return { ok: false, message: `One entry covers up to ${JOURNAL_HOURS_MAX} hours.` };
  return { ok: true, value: Math.round(hours * 100) / 100 };
}

// Journal image markdown is evidence, not writing (Pixl journalRules.ts): it does not count toward the text rule.
// Invisible characters and emoji are not writing either, so they cannot pad an entry up to the required length.
export function journalTextLength(body: string): number {
  return visibleTextLength(body);
}

// Text an entry needs: none beyond a written body when it logs no time; otherwise 100 characters of text per logged hour,
// never fewer than 100 (Pixl: if hours > 0, max(100, round(hours * 100))).
export function journalTextNeeded(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  return Math.max(100, Math.round(hours * 100));
}

// The text rule, checked when the entry is saved (Pixl refuses a short entry at write time with "journal_too_short").
export function checkJournalText(body: string, hours: number): Checked<string> {
  const need = journalTextNeeded(hours);
  if (journalTextLength(body) < need) {
    return { ok: false, message: `An entry that logs ${formatHours(hours)} needs at least ${need} characters of text. Images don't count as text.` };
  }
  return { ok: true, value: body };
}

// Advice shown under the hours field. A long Hardware entry reminds the builder of the project-level recording rule.
export function lapseAdvice(hours: number, track: string): string | null {
  if (track !== "Hardware" || !Number.isFinite(hours) || hours <= LAPSE_ADVICE_OVER) return null;
  return "A Hardware project needs at least one Lapse recording before shipping. Recordings from connected Hackatime projects count, or link one to any one journal entry.";
}

export function formatHours(hours: number): string {
  // Pluralise the number actually shown: hours such as 0.999 round to a displayed "1", which must read "1 hour".
  const shown = Number.isInteger(hours) ? hours : Math.round(hours * 100) / 100;
  return `${shown} ${shown === 1 ? "hour" : "hours"}`;
}

// An entry a reviewer decided: approved on a ship, or given a decision of its own this cycle. Its photos are what that decision was
// made on, so they stay: the builder can add photos, never take one off. A new ship clears an unapproved entry's decision.
export const DECIDED_ENTRY = { OR: [{ status: "approved" }, { reviewAction: { not: null } }] };
export const KEPT_PHOTO_MESSAGE = "A reviewer has decided that entry, so its photos stay. You can still add photos.";
