const CAD_SOURCE = /\.(?:f3d|f3z|fcstd|sldprt|sldasm|blend|scad|ipt|iam|skp|3dm|catpart|prt|kicad_pcb|kicad_sch)$/i;
const STEP_EXPORT = /\.(?:step|stp)$/i;
const CSV_FILE = /\.csv$/i;
const ONSHAPE_URL = /https?:\/\/(?:[a-z0-9-]+\.)*onshape\.com(?:\/|(?=[\s)>]|$))/i;
const VIDEO_URL = /(?:https?:\/\/[^\s<>()]+?\.(?:mp4|m4v|mov|webm)(?:[?#][^\s<>()]*)?)|https?:\/\/(?:www\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/)|vimeo\.com\/\d+)/i;
const BADGE_HOSTS = [
  "img.shields.io",
  "shields.io",
  "badgen.net",
  "badge.fury.io",
  "forthebadge.com",
  "codecov.io",
  "travis-ci.org",
  "travis-ci.com",
  "circleci.com",
  "wakatime.com",
  "hackatime-badge.hackclub.com",
];

export type HardwareCheckState = "pass" | "fail" | "waiting";
export type HardwareFileChecks = {
  bomMissing: HardwareCheckState;
  stepMissing: HardwareCheckState;
  cadSourceMissing: HardwareCheckState;
  readmeNoImage: HardwareCheckState;
};
export type HardwareJournalMedia = { body: string; photos?: number };

function isBadge(source: string): boolean {
  const value = source.trim().toLowerCase();
  if (/\/badge(?:\.svg)?(?:\?|$)/.test(value) || /badge\.svg/.test(value)) return true;
  try {
    const host = new URL(value).hostname;
    return BADGE_HOSTS.some((badgeHost) => host === badgeHost || host.endsWith(`.${badgeHost}`));
  } catch {
    return false;
  }
}

export function readmeHasImage(markdown: string): boolean {
  const sources: string[] = [];
  for (const match of markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) sources.push(match[1]);
  for (const match of markdown.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) sources.push(match[1]);
  const references = new Map<string, string>();
  for (const match of markdown.matchAll(/^\s*\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s|$)/gm)) references.set(match[1].toLowerCase(), match[2]);
  for (const match of markdown.matchAll(/!\[([^\]]*)\]\[([^\]]*)\]/g)) {
    const source = references.get((match[2] || match[1]).toLowerCase());
    if (source) sources.push(source);
  }
  return sources.some((source) => !isBadge(source));
}

function stateForKnownFileList(files: readonly string[] | null | undefined, matches: RegExp): HardwareCheckState {
  if (files == null) return "waiting";
  return files.some((path) => matches.test(path)) ? "pass" : "fail";
}

export function checkHardwareFiles(files: readonly string[] | null | undefined, readmeText?: string | null): HardwareFileChecks {
  const hasCadFile = files?.some((path) => CAD_SOURCE.test(path)) === true;
  const hasOnshapeLink = readmeText != null && ONSHAPE_URL.test(readmeText);
  const cadSourceMissing = hasCadFile || hasOnshapeLink
    ? "pass"
    : files == null || readmeText == null
      ? "waiting"
      : "fail";

  return {
    bomMissing: stateForKnownFileList(files, CSV_FILE),
    stepMissing: stateForKnownFileList(files, STEP_EXPORT),
    cadSourceMissing,
    readmeNoImage: readmeText == null ? "waiting" : readmeHasImage(readmeText) ? "pass" : "fail",
  };
}

export function hasVideoEvidence(markdown: string): boolean {
  if (VIDEO_URL.test(markdown)) return true;
  return /<video\b[^>]*\bsrc\s*=\s*["'][^"']+["']/i.test(markdown);
}

export function checkBuildMedia(
  finishedBuild: boolean | undefined,
  readmeText: string | null | undefined,
  journals: readonly HardwareJournalMedia[],
): HardwareCheckState {
  if (finishedBuild !== true) return "waiting";

  const hasEvidence = (readmeText != null && (readmeHasImage(readmeText) || hasVideoEvidence(readmeText)))
    || journals.some((journal) => (journal.photos ?? 0) > 0 || readmeHasImage(journal.body) || hasVideoEvidence(journal.body));
  if (hasEvidence) return "pass";

  const journalPhotoCountsKnown = journals.every((journal) => typeof journal.photos === "number" && Number.isFinite(journal.photos));
  return readmeText != null && journalPhotoCountsKnown ? "fail" : "waiting";
}