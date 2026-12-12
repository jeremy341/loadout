// The builder's depth as a drill core: approved time in metres, what it is made of by track, and the time still waiting for a
// reviewer. Pure: the rows come from core-box-data.ts. The layers are in the fixed track order, not in the order the time was
// approved, because no approval date is stored.
import { depthMetres, formatDepth, TRACKS, type ApprovedTrackProject, type Track } from "./progress";

// A project in one of these states has been sent in and has no final verdict. A draft or a sent-back project waits for the builder.
export const WAITING_STATUSES = ["submitted", "in-review", "fraud-review", "second-pass"] as const;

// track is null for approved time on a project with no track, so the layers still add up to the depth.
export type CoreLayer = { track: Track | null; minutes: number; metres: number };
export type Core = { metres: number; layers: CoreLayer[]; waitingHours: number };

const positive = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);

export function coreModel(projects: readonly ApprovedTrackProject[], waitingHours: number): Core {
  const totals = new Map<Track | null, number>();
  for (const project of projects) {
    const track = TRACKS.find((candidate) => candidate === project.track) ?? null;
    totals.set(track, (totals.get(track) ?? 0) + positive(project.approvedMinutes));
  }
  const layers: CoreLayer[] = [...TRACKS, null]
    .map((track) => {
      const minutes = totals.get(track) ?? 0;
      return { track, minutes, metres: depthMetres(minutes / 60) };
    })
    .filter((layer) => layer.minutes > 0);
  const metres = depthMetres(layers.reduce((sum, layer) => sum + layer.minutes, 0) / 60);
  // Whole metres per layer can fall short of the whole total. The spare metres go to the layers with the most time left over.
  const spare = metres - layers.reduce((sum, layer) => sum + layer.metres, 0);
  for (const layer of [...layers].sort((a, b) => (b.minutes % 60) - (a.minutes % 60)).slice(0, spare)) layer.metres += 1;
  return { metres, layers, waitingHours: Math.round(positive(waitingHours) * 100) / 100 };
}

export function layerName(layer: CoreLayer): string {
  return layer.track ?? "No track";
}

export function layerDepth(layer: CoreLayer): string {
  return layer.metres > 0 ? `${layer.metres} M` : "<1 M";
}

// The link's name. It starts with the words on screen and says everything, whichever rows the window has room for.
export function coreLabel(core: Core): string {
  const parts = [`Depth ${formatDepth(core.metres)}`];
  parts.push(core.layers.length ? core.layers.map((layer) => `${layerName(layer)} ${layerDepth(layer)}`).join(", ") : "No approved hours yet");
  if (core.waitingHours > 0) parts.push(`${core.waitingHours} ${core.waitingHours === 1 ? "hour" : "hours"} waiting for review`);
  return `${parts.join(". ")}. Open your profile.`;
}
