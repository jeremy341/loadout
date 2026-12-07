// Public Docs track table reader. API: readTracks(DocsSource) -> descriptions for the four technical tracks.
import type { DocsSource } from "../../contracts/docs";

export const TRACKS = ["tools", "systems", "compute", "hardware"] as const;
export type Track = (typeof TRACKS)[number];
export const FOUR_FIELDS_PATH = "/docs/tracks";
export const FOUR_FIELDS_CITATION = "/docs/tracks#the-four-fields";
const MAX_DESCRIPTION_CHARS = 240;

export type TrackDescription = { track: Track; builds: string; evidence: string };
export type TrackDescriptions = Record<Track, TrackDescription>;

const EMPTY: TrackDescriptions = Object.fromEntries(TRACKS.map((track) => [track, { track, builds: "", evidence: "" }])) as TrackDescriptions;

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function columnIndex(header: readonly string[], match: (value: string) => boolean): number {
  return header.findIndex((cell) => match(normalized(cell)));
}

function rowTrack(value: string): Track | undefined {
  return TRACKS.find((track) => normalized(value) === track);
}

function cell(row: string[], index: number): string {
  return (row[index] ?? "").trim().slice(0, MAX_DESCRIPTION_CHARS);
}

function trackTable(header: readonly string[], rows: readonly string[][]): TrackDescriptions {
  const trackCol = columnIndex(header, (value) => value === "track");
  const buildsCol = columnIndex(header, (value) => value.includes("you might build"));
  const evidenceCol = columnIndex(header, (value) => value.includes("helps us understand"));
  if ([trackCol, buildsCol, evidenceCol].some((index) => index < 0)) return EMPTY;
  const out = { ...EMPTY };
  for (const row of rows) {
    const track = rowTrack(row[trackCol] ?? "");
    if (!track) continue;
    out[track] = { track, builds: cell(row, buildsCol), evidence: cell(row, evidenceCol) };
  }
  return out;
}

export async function readTracks(source: DocsSource): Promise<TrackDescriptions> {
  try {
    const tables = await source.tables(FOUR_FIELDS_PATH);
    const table = tables.find((candidate) => columnIndex(candidate.header, (value) => value === "track") >= 0);
    return table ? trackTable(table.header, table.rows) : EMPTY;
  } catch {
    return EMPTY;
  }
}
