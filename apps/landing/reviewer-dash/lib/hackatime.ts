import { db } from "@/lib/platform/db";
import { addDays, dayKey, HISTORY_DAYS, MEDIAN_DAYS } from "@/lib/platform/hackatime/rules";
import { REVIEW_SHIPS, type ReviewShip } from "@/lib/platform/review";
import { shipHourRows } from "@/lib/platform/hackatime/freeze";
import { buildHackatimeReport, buildLapseEvidence, emptyHackatimeReport, sampleHackatimeReport, type HackatimeLinkRow, type HackatimePersonReport, type HackatimeProjectRow, type HackatimeHoursRow, type HackatimeReport, type LapseEvidence } from "./hackatimeEvidence";
import { isRealReviewId, reviewerSamplesOn } from "./reviewerSamples";
import { dayToIso, slackIdFor } from "./sample/index";
import { fetchLapseRecordingsForProject } from "@/lib/platform/lapse-server";

export type { HackatimePersonReport, HackatimeReport, LapseEvidence } from "./hackatimeEvidence";

export type HackatimeContributor = {
  userId: string;
  name?: string;
  sampleIdentity?: string | null;
  sampleProjectNames?: string[];
};

export type HackatimeReadOptions = {
  env?: NodeJS.ProcessEnv;
  now?: Date;
};

function sampleShipFor(identity: string | null | undefined, names: string[]): ReviewShip | null {
  if (!identity) return null;
  return (
    REVIEW_SHIPS.find((ship) => {
      const belongsToPerson =
        slackIdFor(ship.builder) === identity ||
        (ship.collaborators ?? []).some((collaborator) => slackIdFor(collaborator.handle) === identity);
      if (!belongsToPerson || ship.evidence.source !== "hackatime") return false;
      return names.length === 0 || ship.evidence.projects.some((project) => names.includes(project.name));
    }) ?? null
  );
}

function sampleReportFor(identity: string | null | undefined, names: string[], env: NodeJS.ProcessEnv): HackatimeReport {
  if (!reviewerSamplesOn(env)) return emptyHackatimeReport();
  const ship = sampleShipFor(identity, names);
  if (!ship || ship.evidence.source !== "hackatime") return emptyHackatimeReport(true);
  return sampleHackatimeReport(ship.evidence.projects, env, {
    journalDays: ship.journals.map((entry, index) => ({ day: dayToIso(entry.day, index).slice(0, 10), minutes: entry.minutes })),
    languages: ship.evidence.languages,
    trust: ship.evidence.trust,
  });
}

function sampleReports(
  contributors: HackatimeContributor[],
  env: NodeJS.ProcessEnv,
): HackatimePersonReport[] {
  return contributors.map((person) => ({
    userId: person.userId,
    name: person.name ?? person.userId,
    report: sampleReportFor(person.sampleIdentity, person.sampleProjectNames ?? [], env),
  }));
}

function dayDate(date: Date): Date {
  return new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

function projectContributors(
  owner: { id: string; displayName: string },
  collaborators: { personId: string; person: { displayName: string } }[],
  requested: HackatimeContributor[],
): HackatimeContributor[] {
  const people = new Map(requested.map((person) => [person.userId, person]));
  people.set(owner.id, { userId: owner.id, name: people.get(owner.id)?.name ?? owner.displayName });
  for (const collaborator of collaborators) {
    people.set(collaborator.personId, {
      userId: collaborator.personId,
      name: people.get(collaborator.personId)?.name ?? collaborator.person.displayName,
    });
  }
  return [...people.values()];
}

export async function fetchHackatimeReportsForProject(
  projectSeq: number,
  requestedContributors: HackatimeContributor[],
  options: HackatimeReadOptions = {},
): Promise<HackatimePersonReport[]> {
  const env = options.env ?? process.env;
  if (!isRealReviewId(projectSeq)) return sampleReports(requestedContributors, env);

  const project = await db().project.findUnique({
    where: { seq: projectSeq },
    select: {
      id: true,
      owner: { select: { id: true, displayName: true } },
      collaborators: {
        where: { status: "accepted" },
        select: { personId: true, person: { select: { displayName: true } } },
      },
      createdAt: true,
      submittedAt: true,
      status: true,
      hoursFrozenAt: true,
    },
  });
  if (!project) return requestedContributors.map((person) => ({ userId: person.userId, name: person.name ?? person.userId, report: emptyHackatimeReport() }));

  const contributors = projectContributors(project.owner, project.collaborators, requestedContributors);
  const personIds = contributors.map((person) => person.userId);
  if (personIds.length === 0) return [];
  const window = { from: dayDate(project.createdAt), to: dayDate(project.submittedAt ?? options.now ?? new Date()) };
  const ruleFrom = dayDate(new Date(`${addDays(dayKey(window.from), -MEDIAN_DAYS)}T00:00:00.000Z`));
  const [links, mappings, hours] = await Promise.all([
    db().hackatimeLink.findMany({
      where: { personId: { in: personIds } },
      select: { personId: true, lastSyncAt: true, lastStatus: true, lastError: true },
    }),
    db().hackatimeProject.findMany({
      where: { personId: { in: personIds } },
      select: { personId: true, name: true, projectId: true },
    }),
    db().hoursDay.findMany({
      where: { personId: { in: personIds }, day: { gte: ruleFrom, lte: window.to }, source: "hackatime" },
      select: { personId: true, hackatimeName: true, day: true, seconds: true },
    }),
  ]);
  const linkRows = links as ({ personId: string } & HackatimeLinkRow)[];
  const linkByPerson = new Map<string, HackatimeLinkRow>(linkRows.map((link) => [link.personId, link]));
  const mappingRows = mappings as HackatimeProjectRow[];
  // A locked ship reads the copy taken when it was submitted.
  const hourRows = (await shipHourRows(project, hours as HackatimeHoursRow[], mappingRows)) as HackatimeHoursRow[];

  return contributors.map((person) => ({
    userId: person.userId,
    name: person.name ?? person.userId,
    report: buildHackatimeReport({
      personId: person.userId,
      projectId: project.id,
      link: linkByPerson.get(person.userId) ?? null,
      mappings: mappingRows,
      hours: hourRows,
      window,
    }),
  }));
}

export async function fetchHackatimeReportForPlayer(personId: string, options: HackatimeReadOptions = {}): Promise<HackatimeReport> {
  const now = options.now ?? new Date();
  const end = dayDate(now);
  const start = dayDate(new Date(`${addDays(dayKey(end), -HISTORY_DAYS)}T00:00:00.000Z`));
  const ruleStart = dayDate(new Date(`${addDays(dayKey(start), -MEDIAN_DAYS)}T00:00:00.000Z`));
  const [link, mappings, hours] = await Promise.all([
    db().hackatimeLink.findUnique({
      where: { personId },
      select: { lastSyncAt: true, lastStatus: true, lastError: true },
    }),
    db().hackatimeProject.findMany({
      where: { personId },
      select: { personId: true, name: true, projectId: true },
    }),
    db().hoursDay.findMany({
      where: { personId, day: { gte: ruleStart, lte: end }, source: "hackatime" },
      select: { personId: true, hackatimeName: true, day: true, seconds: true },
    }),
  ]);
  return buildHackatimeReport({
    personId,
    projectId: null,
    link,
    mappings: mappings as HackatimeProjectRow[],
    hours: hours as HackatimeHoursRow[],
    window: { from: start, to: end },
  });
}

export async function fetchLapsesForProject(projectSeq: number): Promise<LapseEvidence[]> {
  if (!isRealReviewId(projectSeq)) return [];
  const project = await db().project.findUnique({ where: { seq: projectSeq }, select: { id: true } });
  if (!project) return [];
  const [rows, lookup] = await Promise.all([
    db().journalEntry.findMany({
      where: { projectId: project.id, lapseUrl: { not: null } },
      select: { id: true, title: true, createdAt: true, lapseUrl: true },
      orderBy: { createdAt: "asc" },
    }),
    fetchLapseRecordingsForProject({ id: project.id }),
  ]);
  return buildLapseEvidence(rows, lookup.recordings);
}
