import { db } from "./db";
import { HACKATIME_CONSENT_VERSION, hackatimeOAuthConfig } from "./hackatime/oauth";
import { isNumericLapseHackatimeUserId, lookupLapsesForHackatimeProject, type LapseTimelapse } from "./hackatime/lapses";
import { validateLapseUrl } from "./lapse";

export type LinkedLapseProject = { hackatimeUserId: string; projectKey: string };
export type LapseProjectLookup = { known: boolean; recordings: LapseTimelapse[] };
export type LapseLookupDeps = {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  readLinkedProjects?: (projectId: string) => Promise<readonly LinkedLapseProject[]>;
  readJournalUrls?: (projectId: string) => Promise<readonly unknown[]>;
};

async function readLinkedProjects(projectId: string): Promise<LinkedLapseProject[]> {
  const rows = await db().hackatimeProject.findMany({
    where: { projectId },
    select: {
      name: true,
      person: {
        select: {
          hackatimeLink: {
            select: { hackatimeUserId: true, accessTokenEncrypted: true, consentedAt: true, consentVersion: true },
          },
        },
      },
    },
  });
  return rows.flatMap((row) => {
    const link = row.person.hackatimeLink;
    if (
      !link?.accessTokenEncrypted || !link.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION ||
      !isNumericLapseHackatimeUserId(link.hackatimeUserId)
    ) return [];
    return [{ hackatimeUserId: link.hackatimeUserId, projectKey: row.name }];
  });
}

async function readJournalUrls(projectId: string): Promise<unknown[]> {
  const rows = await db().journalEntry.findMany({ where: { projectId }, select: { lapseUrl: true } });
  return rows.map((row) => row.lapseUrl);
}

export async function fetchLapseRecordingsForProject(
  project: { id: string },
  deps: LapseLookupDeps = {},
): Promise<LapseProjectLookup> {
  const env = deps.env ?? process.env;
  if (!project.id || !hackatimeOAuthConfig(env)) return { known: false, recordings: [] };

  const mappings = await (deps.readLinkedProjects ?? readLinkedProjects)(project.id);
  const linked = mappings.filter((mapping) => isNumericLapseHackatimeUserId(mapping.hackatimeUserId) && mapping.projectKey.trim().length > 0);
  if (linked.length === 0) return { known: false, recordings: [] };

  const results = await Promise.all(linked.map((mapping) => lookupLapsesForHackatimeProject(mapping.hackatimeUserId, mapping.projectKey, { fetch: deps.fetch, env })));
  const recordings = new Map<string, LapseTimelapse>();
  let complete = true;
  for (const result of results) {
    if (result === null) {
      complete = false;
      continue;
    }
    for (const recording of result) recordings.set(recording.id, recording);
  }
  return { known: complete || recordings.size > 0, recordings: [...recordings.values()] };
}

export async function countLapseRecordings(project: { id: string }, deps: LapseLookupDeps = {}): Promise<number | undefined> {
  if (!project.id) return undefined;
  const urls = await (deps.readJournalUrls ?? readJournalUrls)(project.id);
  const pasted = new Set<string>();
  for (const url of urls) {
    const checked = validateLapseUrl(url);
    if (checked.ok) pasted.add(checked.value);
  }

  const lookup = await fetchLapseRecordingsForProject(project, deps);
  if (!lookup.known) return pasted.size > 0 ? pasted.size : undefined;
  const automaticUrls = new Set(lookup.recordings.flatMap((recording) => recording.playbackUrl ? [recording.playbackUrl] : []));
  const fallbackCount = [...pasted].filter((url) => !automaticUrls.has(url)).length;
  return lookup.recordings.length + fallbackCount;
}
