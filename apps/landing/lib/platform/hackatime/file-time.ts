// Time per file, and time per commit, from Hackatime data. Pure. Ported from Pixl's
// apps/internal-dashboard/lib/hackatimeFiles.ts and hackatime.ts (MIT).
import type { Heartbeat, Span } from "./api";

// A heartbeat counts until the next one, but never for more than this: the 2 minute idle rule Hackatime's own spans use.
export const IDLE_CAP_SECONDS = 120;
export const MAX_FILES = 60;

export type FileTime = {
  // Relative to the repository when the file is under the project's folder, else its last two path parts.
  path: string;
  seconds: number;
  // Under a mapped project's folder. False for the terminal, AI tools and other folders.
  inProject: boolean;
};

export type FileTimeReport = {
  totalSeconds: number;
  inProjectSeconds: number;
  outsideSeconds: number;
  // .md and .mdx files in the project: notes rather than code.
  markdownSeconds: number;
  files: FileTime[];
  // Seconds in files beyond the longest MAX_FILES.
  otherSeconds: number;
  // Days that could not be read, so the totals may be short.
  missingDays: number;
};

// "/Users/me/proj/src/a.ts" with project "proj" gives "src/a.ts". Anything outside a mapped project keeps only its last two
// path parts, so a local user name or other folder names never reach the page.
export function relativeEntity(entity: string, projects: readonly string[]): { path: string; inProject: boolean } {
  const normal = String(entity ?? "").replace(/\\/g, "/");
  for (const name of projects) {
    const marker = `/${name}/`;
    const at = normal.indexOf(marker);
    if (at >= 0) {
      const rest = normal.slice(at + marker.length);
      if (rest) return { path: rest.slice(0, 300), inProject: true };
    }
  }
  const parts = normal.split("/").filter(Boolean);
  return { path: (parts.slice(-2).join("/") || "(unknown)").slice(0, 300), inProject: false };
}

const isMarkdown = (path: string): boolean => /\.(md|mdx|markdown)$/i.test(path);

export function aggregateFileTime(heartbeats: readonly Heartbeat[], projects: readonly string[], missingDays = 0): FileTimeReport {
  const wanted = new Set(projects);
  const beats = heartbeats.filter((beat) => wanted.has(beat.project) && Number.isFinite(beat.time)).sort((a, b) => a.time - b.time);
  const per = new Map<string, FileTime>();
  let total = 0;
  for (let i = 0; i < beats.length; i++) {
    const next = beats[i + 1];
    const duration = next ? Math.min(Math.max(next.time - beats[i].time, 0), IDLE_CAP_SECONDS) : IDLE_CAP_SECONDS;
    const { path, inProject } = relativeEntity(beats[i].entity, projects);
    const key = `${inProject ? 1 : 0}:${path}`;
    const row = per.get(key) ?? { path, seconds: 0, inProject };
    row.seconds += duration;
    per.set(key, row);
    total += duration;
  }
  const all = [...per.values()].sort((a, b) => b.seconds - a.seconds || a.path.localeCompare(b.path));
  const inProjectSeconds = all.filter((file) => file.inProject).reduce((sum, file) => sum + file.seconds, 0);
  return {
    totalSeconds: total,
    inProjectSeconds,
    outsideSeconds: total - inProjectSeconds,
    markdownSeconds: all.filter((file) => file.inProject && isMarkdown(file.path)).reduce((sum, file) => sum + file.seconds, 0),
    files: all.slice(0, MAX_FILES),
    otherSeconds: all.slice(MAX_FILES).reduce((sum, file) => sum + file.seconds, 0),
    missingDays,
  };
}

// Overlapping spans (two projects, or two people) become one, so no second is counted twice for a commit.
export function mergeSpans(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else out.push({ ...span });
  }
  return out;
}

function overlap(spans: readonly Span[], from: number, to: number): number {
  let sum = 0;
  for (const span of spans) {
    if (span.end <= from) continue;
    if (span.start >= to) break;
    sum += Math.min(span.end, to) - Math.max(span.start, from);
  }
  return Math.max(0, Math.round(sum));
}

// The tracked seconds between each commit and the one before it. The oldest commit stays unknown (its window starts before the
// ones read), and so does one whose window starts before `knownFrom`, where no spans were read. `spans` must be merged.
export function attachTrackedTime(commits: { date: string; tracked?: number }[], spans: readonly Span[], knownFrom = 0): void {
  const dated = commits.filter((commit) => commit.date).sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < dated.length; i++) {
    const from = Date.parse(dated[i - 1].date) / 1000;
    const to = Date.parse(dated[i].date) / 1000;
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || from < knownFrom) continue;
    dated[i].tracked = overlap(spans, from, to);
  }
}
