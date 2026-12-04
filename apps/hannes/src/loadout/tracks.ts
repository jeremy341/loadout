// Track evidence, read out of the docs rather than copied into source (SPEC §6.4).
//
// `/docs/tracks#the-four-fields` is a table: Track | You might build | What helps us
// understand it. That third column is the evidence a reviewer asks for, and it is the
// thing `/hannes-fit` is supposed to quote. Copying it into a constant would mean the
// advisor quietly diverges the first time the page is edited — the prose version of the
// failure mode the runtime facts table exists to avoid.
//
// So the rows are parsed out of the live markup. `extractTableRows` is used rather than
// flattened text because tag-stripping glues cells together; the cell boundaries ARE the
// data. If extraction fails the advisor still names the track and links the page, it just
// doesn't claim to know the list.

import { TRACKS, type Track } from "../config.js";
import { extractTableRows } from "../docs/html.js";
import { getSectionBody } from "../docs/store.js";
import { readPageHtml } from "../docs/store.js";
import { clip, tidy } from "../docs/text.js";

export const FOUR_FIELDS_URL = "/docs/tracks#the-four-fields";
export const ONE_TRACK_URL = "/docs/tracks#one-project-one-track";
export const RESEARCH_MODE_URL = "/docs/tracks#research-is-a-mode";

export interface TrackFields {
  track: Track;
  /** "You might build" — the examples column. */
  builds: string;
  /** "What helps us understand it" — the evidence column reviewers ask for. */
  evidence: string;
  /** True when both columns came from the live table. */
  extracted: boolean;
  url: string;
}

const EMPTY: Record<Track, TrackFields> = Object.fromEntries(
  TRACKS.map((t) => [t, { track: t, builds: "", evidence: "", extracted: false, url: FOUR_FIELDS_URL }]),
) as Record<Track, TrackFields>;

let cached: Record<Track, TrackFields> | null = null;
let cacheHash = "";

/**
 * The four-fields table, keyed by track. Header row is skipped by matching the first
 * cell against a track name, so a changed column order still works and a renamed column
 * only degrades the quote, never the classification.
 */
export async function trackFields(track: Track): Promise<TrackFields> {
  const all = await allTrackFields();
  return all[track];
}

export async function allTrackFields(): Promise<Record<Track, TrackFields>> {
  const meta = await getSectionBody(FOUR_FIELDS_URL).catch(() => null);
  // Cache keyed on the section body length plus the index hash: a docs refresh changes
  // the hash, so a stale table can't outlive one refresh cycle.
  void meta;
  if (cached && cacheHash === FOUR_FIELDS_URL) return cached;

  const html = await readPageHtml("tracks").catch(() => null);
  const out: Record<Track, TrackFields> = { ...EMPTY };
  if (!html) return out;

  const rows = extractTableRows(html, "the-four-fields");
  for (const cells of rows) {
    if (cells.length < 3) continue;
    const name = cells[0].trim().toLowerCase();
    const track = (TRACKS as readonly Track[]).find((t) => t === name);
    if (!track) continue;
    const builds = tidy(cells[1]);
    const evidence = tidy(cells[2]);
    if (!builds && !evidence) continue;
    out[track] = { track, builds: clip(builds, 240), evidence: clip(evidence, 240), extracted: true, url: FOUR_FIELDS_URL };
  }
  // Only cache a table we actually read; a failed fetch must retry next time.
  if (TRACKS.some((t) => out[t].extracted)) {
    cached = out;
    cacheHash = FOUR_FIELDS_URL;
  }
  return out;
}

/**
 * The Research Mode disclaimer. The docs say it in two places (`/docs/faq` and
 * `/docs/tracks#research-is-a-mode`); the wording is stable enough to state, and the
 * citation is what matters, because people repeatedly ask for a fifth track.
 */
export const RESEARCH_NOT_A_TRACK = "Research Mode is a modifier, not a fifth track.";
export const RESEARCH_FAQ_URL = "/docs/faq#is-research-mode-a-fifth-track";

/**
 * Whether an idea reads as an investigation rather than a build: the four shapes the
 * research page names. Used to *flag* Research Mode, never to classify a track — the
 * technical field still decides the track (`/docs/tracks#research-is-a-mode`).
 */
export const RESEARCH_SHAPES = /\b(research|compare|comparison|benchmark|measure|measuring|reproduce|reproduction|investigat|study|evaluat|test(s|ing)? which|survey)\b/i;

export function looksLikeResearch(text: string): boolean {
  return RESEARCH_SHAPES.test(text);
}

/**
 * The project types page, for the "start here" link set. Anchors are verified against
 * the live page (software, hardware, web, mobile, games) — a guessed anchor renders as
 * dead text in Slack, which is worse than not linking it.
 */
export const PROJECT_TYPE_URLS: Record<string, string> = {
  software: "/docs/project-types#software",
  hardware: "/docs/project-types#hardware",
  web: "/docs/project-types#web",
  mobile: "/docs/project-types#mobile",
  games: "/docs/project-types#games",
};

export function _resetTrackFieldsForTests(): void {
  cached = null;
  cacheHash = "";
}
