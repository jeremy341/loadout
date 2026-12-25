import { addDays, MEDIAN_DAYS, normaliseDays, type DayFlag } from "@/lib/platform/hackatime/rules";
import type { LapseTimelapse } from "@/lib/platform/hackatime/lapses";
import type { Insights, SessionCounts } from "@/lib/platform/hackatime/review-evidence";
import { spreadSeconds } from "./hackatimeCharts";
import { reviewerSamplesOn } from "./reviewerSamples";

export type HackatimeLinkRow = {
  lastSyncAt: Date | null;
  lastStatus: string | null;
  lastError: string | null;
};

export type HackatimeProjectRow = {
  personId: string;
  name: string;
  projectId: string | null;
};

export type HackatimeHoursRow = {
  personId: string;
  hackatimeName: string;
  day: Date;
  seconds: number;
};

export type HackatimeFlag = Pick<DayFlag, "kind" | "seconds">;

export type HackatimeDayEvidence = {
  day: string;
  seconds: number;
  flags: HackatimeFlag[];
};

// One Hackatime project's stored time inside the report's window, with the first and last day it was coded.
export type HackatimeProjectTime = { name: string; seconds: number; firstDay: string; lastDay: string };

// "3h 20m", "20m", "45s".
export function formatSeconds(seconds: number): string {
  if (seconds > 0 && seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export type HackatimeReport = {
  scope: "project" | "account";
  linked: boolean;
  sample: boolean;
  lastSyncAt: string | null;
  syncStatus: string | null;
  syncError: string | null;
  projectNames: string[];
  totalSeconds: number | null;
  days: HackatimeDayEvidence[];
  // Longest first. Empty for sample evidence without stored days.
  projects: HackatimeProjectTime[];
  // A sample ship's own languages, trust and session counts. A real report never has it: those are read live.
  sampleDetail?: { insights: Insights; sessions: SessionCounts };
};

export type HackatimePersonReport = {
  userId: string;
  name: string;
  report: HackatimeReport;
};

// Why there is no tracked figure to show. Missing data is never a zero.
export function hackatimeMissingReason(report: HackatimeReport | undefined): string {
  if (report?.sample) return "No sample time";
  if (!report?.linked) return "Not connected";
  if (report.projectNames.length === 0) return "No Hackatime project linked";
  if (!report.syncStatus) return "Not synced yet";
  if (report.syncStatus !== "ok") return "Last sync failed";
  return "No time recorded";
}

/** One person's Hackatime time as a figure ("0m" for a stored zero), or why there is none. */
export const hackatimeTimeText = (report: HackatimeReport | undefined): string =>
  report && report.totalSeconds !== null ? formatSeconds(report.totalSeconds) : hackatimeMissingReason(report);

/** A ship's Hackatime time across its people. A partial total says how many people it leaves out. */
export function hackatimeSummaryText(people: HackatimePersonReport[]): string {
  const known = people.flatMap((person) => (person.report.totalSeconds === null ? [] : [person.report.totalSeconds]));
  if (known.length === 0) {
    const reasons = [...new Set(people.map((person) => hackatimeMissingReason(person.report)))];
    return reasons.join(", ") || hackatimeMissingReason(undefined);
  }
  const total = formatSeconds(known.reduce((sum, seconds) => sum + seconds, 0));
  const missing = people.length - known.length;
  return missing === 0 ? total : `${total} (${missing} of ${people.length} people without data)`;
}

export type HackatimeReportInput = {
  personId: string;
  projectId: string | null;
  link: HackatimeLinkRow | null;
  mappings: HackatimeProjectRow[];
  hours: HackatimeHoursRow[];
  window: { from: Date; to: Date };
  sample?: boolean;
};

const dateKey = (date: Date): string => date.toISOString().slice(0, 10);

export function emptyHackatimeReport(sample = false, scope: HackatimeReport["scope"] = "project"): HackatimeReport {
  return {
    scope,
    linked: false,
    sample,
    lastSyncAt: null,
    syncStatus: null,
    syncError: null,
    projectNames: [],
    totalSeconds: null,
    days: [],
    projects: [],
  };
}

export type SampleHackatimeProject = { name: string; minutes: number; sessions?: number };
export type SampleHackatimeExtra = {
  // The sample's journal days, "YYYY-MM-DD", with the minutes each one logs.
  journalDays: { day: string; minutes: number }[];
  languages: { name: string; percent: number }[];
  trust: string;
};

export function sampleHackatimeReport(
  projects: SampleHackatimeProject[],
  env: NodeJS.ProcessEnv = process.env,
  extra?: SampleHackatimeExtra,
): HackatimeReport {
  if (!reviewerSamplesOn(env) || projects.length === 0) return emptyHackatimeReport();
  const totalSeconds = projects.reduce((sum, project) => sum + project.minutes * 60, 0);
  const logged = [...(extra?.journalDays ?? [])].filter((row) => row.minutes > 0).sort((a, b) => a.day.localeCompare(b.day));
  const parts = spreadSeconds(totalSeconds, logged.map((row) => row.minutes));
  const byDay = new Map<string, number>();
  logged.forEach((row, index) => byDay.set(row.day, (byDay.get(row.day) ?? 0) + parts[index]));
  const days = [...byDay].map(([day, seconds]) => ({ day, seconds, flags: [] }));
  const sessions = Object.fromEntries(projects.map((project) => [project.name, project.sessions ?? 0]));
  const sessionTotal = Object.values(sessions).reduce((sum, count) => sum + count, 0);
  return {
    scope: "project",
    linked: true,
    sample: true,
    lastSyncAt: null,
    syncStatus: "sample",
    syncError: null,
    projectNames: projects.map((project) => project.name),
    totalSeconds,
    days,
    projects: days.length === 0 ? [] : projects
      .map((project) => ({ name: project.name, seconds: project.minutes * 60, firstDay: days[0].day, lastDay: days[days.length - 1].day }))
      .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name)),
    ...(extra
      ? {
          sampleDetail: {
            insights: {
              projectLanguages: extra.languages.map((row) => ({ name: row.name, percent: row.percent, seconds: Math.round((totalSeconds * row.percent) / 100) })),
              languages: [], editors: [], operatingSystems: [], machines: [],
              trust: { level: extra.trust, value: 0 },
            },
            sessions: { total: sessionTotal, longestSeconds: 0, byProject: sessions },
          },
        }
      : {}),
  };
}

export function buildHackatimeReport(input: HackatimeReportInput): HackatimeReport {
  const { personId, projectId, link, mappings, hours, window } = input;
  if (!link) return emptyHackatimeReport(input.sample);

  const ownMappings = mappings.filter((row) => row.personId === personId && row.name.trim());
  const scopedMappings = projectId ? ownMappings.filter((row) => row.projectId === projectId) : ownMappings;
  const projectNames = [...new Set(scopedMappings.map((row) => row.name))].sort((a, b) => a.localeCompare(b));
  const selectedNames = new Set(projectNames);
  const from = dateKey(window.from);
  const to = dateKey(window.to);
  const ownHours = hours.filter((row) => row.personId === personId && dateKey(row.day) <= to);
  const selectedHours = ownHours.filter((row) => dateKey(row.day) >= from && selectedNames.has(row.hackatimeName));
  const ruleFrom = addDays(from, -MEDIAN_DAYS);
  const ruleHours = ownHours.filter((row) => dateKey(row.day) >= ruleFrom);
  const mappingByName = new Map(ownMappings.map((row) => [row.name, row.projectId]));
  const normalized = normaliseDays(
    ruleHours.map((row) => ({
      day: dateKey(row.day),
      name: row.hackatimeName,
      seconds: row.seconds,
      projectId: mappingByName.get(row.hackatimeName) ?? null,
    })),
    window.to,
  );
  const flagsByDay = new Map<string, HackatimeFlag[]>();
  for (const flag of normalized.flags) flagsByDay.set(flag.day, [...(flagsByDay.get(flag.day) ?? []), flag]);

  const secondsByDay = new Map<string, number>();
  const byProject = new Map<string, HackatimeProjectTime>();
  for (const row of selectedHours) {
    const seconds = Number.isFinite(row.seconds) && row.seconds > 0 ? Math.round(row.seconds) : 0;
    const day = dateKey(row.day);
    secondsByDay.set(day, (secondsByDay.get(day) ?? 0) + seconds);
    if (seconds === 0) continue;
    const project = byProject.get(row.hackatimeName) ?? { name: row.hackatimeName, seconds: 0, firstDay: day, lastDay: day };
    project.seconds += seconds;
    if (day < project.firstDay) project.firstDay = day;
    if (day > project.lastDay) project.lastDay = day;
    byProject.set(row.hackatimeName, project);
  }
  const days = [...secondsByDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, seconds]) => ({ day, seconds, flags: flagsByDay.get(day) ?? [] }));
  const totalSeconds = selectedHours.reduce(
    (sum, row) => sum + (Number.isFinite(row.seconds) && row.seconds > 0 ? Math.round(row.seconds) : 0),
    0,
  );

  return {
    scope: projectId ? "project" : "account",
    linked: true,
    sample: input.sample ?? false,
    lastSyncAt: link.lastSyncAt?.toISOString() ?? null,
    syncStatus: link.lastStatus,
    syncError: link.lastError,
    projectNames,
    totalSeconds: selectedHours.length > 0 ? totalSeconds : null,
    days,
    projects: [...byProject.values()].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name)),
  };
}

export type LapseEvidence =
  | {
      id: string;
      source: "hackatime";
      name: string;
      duration: number;
      playbackUrl: string | null;
      thumbnailUrl: string | null;
    }
  | {
      id: string;
      source: "journal";
      title: string | null;
      createdAt: string;
      url: string;
    };

export type LapseEvidenceRow = {
  id: string;
  title: string | null;
  createdAt: Date;
  lapseUrl: string | null;
};

export function buildLapseEvidence(rows: LapseEvidenceRow[], recordings: LapseTimelapse[] = []): LapseEvidence[] {
  const automatic: LapseEvidence[] = recordings.map((recording, index) => ({
    ...recording,
    id: `hackatime-${recording.id}-${index}`,
    source: "hackatime",
  }));
  const journal: LapseEvidence[] = rows
    .flatMap((row) => {
      const url = row.lapseUrl?.trim();
      return url ? [{ id: `journal-${row.id}`, source: "journal" as const, title: row.title?.trim() || null, createdAt: row.createdAt.toISOString(), url }] : [];
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [...automatic, ...journal];
}
