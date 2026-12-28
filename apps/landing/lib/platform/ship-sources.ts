// What the ship check reads from outside the project row. The submit action and every page that previews the check load it here,
// so the preview and the submit agree. Hardware also reads the repository's file list and counts its Lapse recordings.
import { db } from "./db";
import { HACKATIME_CONSENT_VERSION, hackatimeLinkEnabled, hackatimeOAuthConfig } from "./hackatime/oauth";
import { hcaAddressOn } from "./hca";
import { countLapseRecordings } from "./lapse-server";
import { fetchGithubReadme, fetchGithubRepoFiles, type ReadOptions } from "./readme-source";
import { uploadsEnabled } from "./uploads";

export type ShipSources = {
  readmeText: string | null;
  repoFiles?: string[] | null;
  lapseRecordings?: number;
  hasCover?: boolean;
  hackatimeSeconds?: number | null;
  hasMailingAddress?: boolean | null;
};
type SourceProject = { id: string; ownerId: string; track: string | null; repoUrl: string | null };

async function hasCover(projectId: string): Promise<boolean | undefined> {
  if (!uploadsEnabled()) return undefined;
  return Boolean(await db().journalMedia.findFirst({ where: { projectId, kind: "cover", deletedAt: null }, select: { id: true } }));
}

// The owner's synced seconds on the Hackatime projects mapped to this project. null when that is not real data: the link is off or
// was never consented to, the last sync failed, or nothing is mapped.
async function hackatimeSeconds(project: SourceProject): Promise<number | null> {
  if (project.track === "Hardware" || !hackatimeLinkEnabled() || !hackatimeOAuthConfig()) return null;
  const link = await db().hackatimeLink.findUnique({
    where: { personId: project.ownerId },
    select: { consentedAt: true, consentVersion: true, lastStatus: true },
  });
  if (!link?.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION || link.lastStatus !== "ok") return null;
  const rows = await db().hackatimeProject.findMany({ where: { personId: project.ownerId, projectId: project.id }, select: { totalSeconds: true } });
  return rows.length === 0 ? null : rows.reduce((sum, row) => sum + row.totalSeconds, 0);
}

// Only the yes or no flag is read. It is ignored while the address scope is off, so an old "no" never blocks.
async function hasMailingAddress(ownerId: string): Promise<boolean | null> {
  if (!hcaAddressOn()) return null;
  const person = await db().person.findUnique({ where: { id: ownerId }, select: { hcaHasAddress: true } });
  return person?.hcaHasAddress ?? null;
}

async function repositorySources(project: SourceProject, options: ReadOptions): Promise<ShipSources> {
  if (project.track !== "Hardware") return { readmeText: await fetchGithubReadme(project.repoUrl, undefined, options) };

  const [readmeText, repoFiles, lapseRecordings] = await Promise.all([
    fetchGithubReadme(project.repoUrl, undefined, options),
    fetchGithubRepoFiles(project.repoUrl, undefined, options),
    countLapseRecordings(project).catch(() => undefined),
  ]);
  // An empty README means "missing" only when the repository tree was read and holds no root README.
  const hasRootReadme = repoFiles?.some((path) => !path.includes("/") && /^readme(?:\.(?:md|markdown|mdx|txt|rst))?$/i.test(path)) === true;
  const unread = readmeText === "" && (repoFiles === null || hasRootReadme);
  return { readmeText: unread ? null : readmeText, repoFiles, lapseRecordings };
}

// A page view passes rememberFailure; the submit action does not, so a submit always asks GitHub again after a failure.
export async function shipSources(project: SourceProject, options: ReadOptions = {}): Promise<ShipSources> {
  const [repository, cover, seconds, address] = await Promise.all([
    repositorySources(project, options),
    hasCover(project.id),
    hackatimeSeconds(project),
    hasMailingAddress(project.ownerId),
  ]);
  return { ...repository, hasCover: cover, hackatimeSeconds: seconds, hasMailingAddress: address };
}
