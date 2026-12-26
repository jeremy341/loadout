// Live Hackatime reads for the review desk: languages, editors, machines and the trust factor, time per file, and the spans behind
// each commit's tracked time and the coding session counts. Server only. Every read uses the builder's own consented token and is limited to the Hackatime projects
// they mapped to this LOADOUT project.
//
// The consent builders accept today covers project names and daily time spans (app/_components/platform/HackatimeProjects.tsx).
// Spans are therefore read whenever Hackatime is connected. Everything else stays off until LOADOUT_HACKATIME_REVIEW_DETAIL=on,
// which should follow a consent text (and HACKATIME_CONSENT_VERSION) that names those reads.
import { db } from "../db";
import {
  fetchAccountStats,
  fetchOwnHeartbeats,
  fetchSpans,
  fetchTrustFactor,
  type AccountStats,
  type ApiDeps,
  type Heartbeat,
  type Span,
  type TrustFactor,
} from "./api";
import { aggregateFileTime, mergeSpans, type FileTimeReport } from "./file-time";
import { accessTokenForSync } from "./oauth-data";
import { hackatimeLinkEnabled, hackatimeOAuthConfig, HACKATIME_CONSENT_VERSION } from "./oauth";
import { addDays, dayKey, HISTORY_DAYS } from "./rules";

export const MAX_FILE_DAYS = 60;
const HEARTBEAT_TIMEOUT_MS = 20_000;
const CONCURRENCY = 4;
const SPAN_CACHE_MS = 5 * 60 * 1000;

export const NOT_CONNECTED = "Hackatime isn't connected on this site.";
export const DETAIL_OFF = "Live Hackatime detail is switched off on this site.";

export function reviewDetailState(env: NodeJS.ProcessEnv = process.env): "not-connected" | "switched-off" | "on" {
  if (!hackatimeLinkEnabled(env) || !hackatimeOAuthConfig(env)) return "not-connected";
  return env.LOADOUT_HACKATIME_REVIEW_DETAIL?.trim() === "on" ? "on" : "switched-off";
}

export type Detail<T> = { ok: true; data: T } | { ok: false; message: string };
const fail = <T>(message: string): Detail<T> => ({ ok: false, message });

type Account = { hackatimeUserId: string; token: string; names: string[] };

// One builder's consented account and the Hackatime projects they mapped to this project.
async function accountFor(personId: string, projectId: string, now: Date): Promise<Detail<Account>> {
  const [link, mapped] = await Promise.all([
    db().hackatimeLink.findUnique({
      where: { personId },
      select: { hackatimeUserId: true, accessTokenEncrypted: true, refreshTokenEncrypted: true, tokenExpiresAt: true, consentedAt: true, consentVersion: true },
    }),
    db().hackatimeProject.findMany({ where: { personId, projectId }, select: { name: true }, orderBy: { name: "asc" }, take: 50 }),
  ]);
  if (!link?.accessTokenEncrypted || !link.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION)
    return fail("This person has not linked Hackatime.");
  if (mapped.length === 0) return fail("No Hackatime project is mapped to this project.");
  try {
    const token = await accessTokenForSync(
      {
        personId,
        hackatimeUserId: link.hackatimeUserId,
        accessTokenEncrypted: link.accessTokenEncrypted,
        refreshTokenEncrypted: link.refreshTokenEncrypted,
        tokenExpiresAt: link.tokenExpiresAt,
      },
      now,
    );
    if (!token) return fail("This person has not linked Hackatime.");
    return { ok: true, data: { hackatimeUserId: link.hackatimeUserId, token, names: mapped.map((row) => row.name) } };
  } catch {
    return fail("Hackatime refused the stored sign-in. The builder can connect it again.");
  }
}

export type Insights = AccountStats & { trust: TrustFactor | null; projectLanguages: AccountStats["languages"] };

export async function loadInsights(personId: string, projectId: string, deps: ApiDeps = {}, now: Date = new Date()): Promise<Detail<Insights>> {
  const state = reviewDetailState();
  if (state !== "on") return fail(state === "not-connected" ? NOT_CONNECTED : DETAIL_OFF);
  const account = await accountFor(personId, projectId, now);
  if (!account.ok) return account;
  const { hackatimeUserId, token, names } = account.data;
  const withToken = { ...deps, token };
  const [all, scoped, trust] = await Promise.allSettled([
    fetchAccountStats(hackatimeUserId, [], withToken),
    fetchAccountStats(hackatimeUserId, names, withToken),
    fetchTrustFactor(hackatimeUserId, withToken),
  ]);
  if (all.status !== "fulfilled") return fail("Hackatime could not be read. Try again in a minute.");
  return {
    ok: true,
    data: {
      ...all.value,
      projectLanguages: scoped.status === "fulfilled" ? scoped.value.languages : [],
      trust: trust.status === "fulfilled" ? trust.value : null,
    },
  };
}

// Heartbeats are asked for only on the days that already have stored time on the mapped projects.
export async function loadFileTime(
  personId: string,
  projectId: string,
  window: { from: Date; to: Date; until?: Date },
  deps: ApiDeps = {},
  now: Date = new Date(),
): Promise<Detail<FileTimeReport>> {
  const state = reviewDetailState();
  if (state !== "on") return fail(state === "not-connected" ? NOT_CONNECTED : DETAIL_OFF);
  const account = await accountFor(personId, projectId, now);
  if (!account.ok) return account;
  const { token, names } = account.data;
  const rows = await db().hoursDay.findMany({
    where: { personId, hackatimeName: { in: names }, day: { gte: new Date(`${dayKey(window.from)}T00:00:00.000Z`), lte: window.to }, seconds: { gt: 0 } },
    select: { day: true },
    distinct: ["day"],
    orderBy: { day: "asc" },
  });
  const days = rows.map((row) => dayKey(row.day));
  if (days.length === 0) return fail("No stored coding time on the mapped projects.");
  if (days.length > MAX_FILE_DAYS) return fail(`Too many days (${days.length}) to load at once. The limit is ${MAX_FILE_DAYS}.`);

  const wanted = new Set(names);
  const beats: Heartbeat[] = [];
  let missingDays = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, days.length) }, async () => {
      while (next < days.length) {
        const day = days[next++];
        try {
          // Only the mapped projects are kept; the rest of the day is dropped here and never stored.
          for (const beat of await fetchOwnHeartbeats(day, { ...deps, token, timeoutMs: deps.timeoutMs ?? HEARTBEAT_TIMEOUT_MS }))
            if (wanted.has(beat.project) && (!window.until || beat.time <= window.until.getTime() / 1000)) beats.push(beat);
        } catch {
          missingDays++;
        }
      }
    }),
  );
  if (missingDays === days.length) return fail("Hackatime did not return any heartbeats.");
  return { ok: true, data: aggregateFileTime(beats, names, missingDays) };
}

const spanCache = new Map<string, { byName: Map<string, Span[]>; at: number }>();

// The first moment the 120 days the sync reads cover, in unix seconds. Nothing older is used.
const knownFromAt = (now: Date): number => Date.parse(`${addDays(dayKey(now), -HISTORY_DAYS)}T00:00:00Z`) / 1000;

// One person's spans per Hackatime project mapped to this project, kept for five minutes.
async function personSpans(personId: string, projectId: string, deps: ApiDeps, now: Date): Promise<Detail<Map<string, Span[]>>> {
  const key = `${personId}:${projectId}`;
  const hit = deps.fetch ? undefined : spanCache.get(key);
  if (hit && now.getTime() - hit.at < SPAN_CACHE_MS) return { ok: true, data: hit.byName };
  const account = await accountFor(personId, projectId, now);
  if (!account.ok) return account;
  const byName = new Map<string, Span[]>();
  try {
    for (const name of account.data.names) byName.set(name, await fetchSpans(account.data.hackatimeUserId, name, { ...deps, token: account.data.token }));
  } catch {
    return fail("Hackatime could not be read. Try again in a minute.");
  }
  if (!deps.fetch) {
    if (spanCache.size >= 200) spanCache.delete(spanCache.keys().next().value ?? "");
    spanCache.set(key, { byName, at: now.getTime() });
  }
  return { ok: true, data: byName };
}

// Coding sessions behind each mapped Hackatime project inside the ship's window. A session is one Hackatime span, as in Pixl. Only
// counts and one length leave here, never when somebody coded.
export type SessionCounts = { total: number; longestSeconds: number; byProject: Record<string, number> };
export async function loadSessions(
  personId: string,
  projectId: string,
  window: { from: Date; to: Date; until?: Date },
  deps: ApiDeps = {},
  now: Date = new Date(),
): Promise<Detail<SessionCounts>> {
  if (reviewDetailState() === "not-connected") return fail(NOT_CONNECTED);
  const read = await personSpans(personId, projectId, deps, now);
  if (!read.ok) return read;
  const from = Math.max(knownFromAt(now), Date.parse(`${dayKey(window.from)}T00:00:00Z`) / 1000);
  // A frozen ship ends at the second it was submitted, not at the end of that day.
  const to = window.until ? window.until.getTime() / 1000 : Date.parse(`${addDays(dayKey(window.to), 1)}T00:00:00Z`) / 1000;
  const counts: SessionCounts = { total: 0, longestSeconds: 0, byProject: {} };
  for (const [name, spans] of read.data) {
    const inside = spans.filter((span) => span.end > from && span.start < to);
    counts.byProject[name] = inside.length;
    counts.total += inside.length;
    for (const span of inside) counts.longestSeconds = Math.max(counts.longestSeconds, Math.round(Math.min(span.end, to) - Math.max(span.start, from)));
  }
  return { ok: true, data: counts };
}

// The merged spans of everyone on a project, for tracked time per commit. Null unless every one of them can be read: with a
// teammate missing, their commits would look like code that arrived with no time behind it.
export async function loadProjectSpans(
  projectId: string,
  personIds: readonly string[],
  deps: ApiDeps = {},
  now: Date = new Date(),
  until: Date | null = null,
): Promise<{ spans: Span[]; knownFrom: number } | null> {
  if (reviewDetailState() === "not-connected" || personIds.length === 0) return null;
  const knownFrom = knownFromAt(now);
  const spans: Span[] = [];
  for (const personId of personIds) {
    const read = await personSpans(personId, projectId, deps, now);
    if (!read.ok) return null;
    for (const own of read.data.values()) spans.push(...own);
  }
  const end = until ? until.getTime() / 1000 : null;
  const clipped = end === null ? spans : spans.filter((span) => span.start < end).map((span) => ({ ...span, end: Math.min(span.end, end) }));
  return { spans: mergeSpans(clipped).filter((span) => span.end > knownFrom), knownFrom };
}
