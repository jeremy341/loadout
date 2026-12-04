// What the New project wizard remembers between runs: the kind and track of the last project made, so a later project can open as one
// compact page with them already chosen. Pure functions only; the wizard reads and writes localStorage inside try/catch and works
// without it (no memory means the first-run steps).
//   WIZARD_MEMORY_KEY            the localStorage key
//   rememberedChoice(text)       the saved { kind, track }, or null for anything missing, old or invalid
//   memoryText(track)            the text to save for a track, or null when the track is not one a project can have
//   readMemory, rememberTrack   the guarded localStorage side (browser only)
import { kindOfTrack, SOFTWARE_TRACKS, type ProjectKind } from "./projects";

export const WIZARD_MEMORY_KEY = "loadout-new-project-last";

export type RememberedChoice = { kind: ProjectKind; track: string };

const isTrack = (track: string) => track === "Hardware" || (SOFTWARE_TRACKS as readonly string[]).includes(track);

export function rememberedChoice(text: string | null): RememberedChoice | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as { track?: unknown };
    if (typeof raw.track !== "string" || !isTrack(raw.track)) return null;
    const kind = kindOfTrack(raw.track);
    return kind ? { kind, track: raw.track } : null;
  } catch {
    return null;
  }
}

export function memoryText(track: string): string | null {
  return isTrack(track) ? JSON.stringify({ track }) : null;
}

// Browser side. Storage can be blocked or full, so every access is wrapped; without it the first-run steps show.
export function readMemory(): string | null {
  try {
    return window.localStorage.getItem(WIZARD_MEMORY_KEY);
  } catch {
    return null;
  }
}

export function rememberTrack(track: string): void {
  const text = memoryText(track);
  if (!text) return;
  try {
    window.localStorage.setItem(WIZARD_MEMORY_KEY, text);
  } catch {
    // Nothing to do: the next project simply opens with the steps again.
  }
}
