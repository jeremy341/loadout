// What the ship check reads from outside services. The submit action and every page that previews the check load it here, so
// the preview and the submit agree. Hardware also reads the repository's file list and counts its Lapse recordings.
import { countLapseRecordings } from "./lapse-server";
import { fetchGithubReadme, fetchGithubRepoFiles } from "./readme-source";

export type ShipSources = { readmeText: string | null; repoFiles?: string[] | null; lapseRecordings?: number };

export async function shipSources(project: { id: string; track: string | null; repoUrl: string | null }): Promise<ShipSources> {
  if (project.track !== "Hardware") return { readmeText: await fetchGithubReadme(project.repoUrl) };

  const [readmeText, repoFiles, lapseRecordings] = await Promise.all([
    fetchGithubReadme(project.repoUrl),
    fetchGithubRepoFiles(project.repoUrl),
    countLapseRecordings(project).catch(() => undefined),
  ]);
  // An empty README means "missing" only when the repository tree was read and holds no root README.
  const hasRootReadme = repoFiles?.some((path) => !path.includes("/") && /^readme(?:\.(?:md|markdown|mdx|txt|rst))?$/i.test(path)) === true;
  const unread = readmeText === "" && (repoFiles === null || hasRootReadme);
  return { readmeText: unread ? null : readmeText, repoFiles, lapseRecordings };
}
