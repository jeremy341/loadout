// Hackatime link, project mapping and sync. Server only (uses the database). Every write records an AuditEvent in the same
// transaction (lib/platform/audit.ts). Audit rows and results never carry a Hackatime user id or a response body.
//
// API:
//   mapProjectNamesInTransaction(tx, personId, names, projectId) -> a member's own projects, for project creation
//   mapTeamProjects(personId, names, projectId)    -> a teammate maps theirs while the project is open
//   setProjectHackatime(personId, projectId, names) -> the owner sets which of their Hackatime projects belong to an open project
//   projectCodingTime(personId, projectId)     -> the owner's Hackatime projects and their time, for the project page
//   syncPerson(personId, now)                      -> SyncResult     fetch, normalise, replace the 120 day window, update the link
//   manualRefresh(personId, now)                   -> SyncResult     syncPerson behind a 10 minute limit (rate-limited, retryAt)
//   listLinkedPersonIds()                          -> string[]       linked people who are not banned, oldest link first
//   SyncResult: { ok: true, days, flagged } | { ok: false, code } where code is "not-linked" | "banned" | "rate-limited" | HackatimeErrorCode
import { NOT_ARCHIVED } from "../project-shelf";
import { isLocked } from "../ship";
import type { Prisma } from "../../generated/prisma/client";
import { recordAudit } from "../audit";
import { db } from "../db";
import {
  dailySecondsFor,
  fetchProjects,
  HackatimeApiError,
  type DailyRow,
  type HackatimeErrorCode,
  type ProjectTotal,
} from "./api";
import { canManualRefresh, dayKey, addDays, HISTORY_DAYS, MANUAL_REFRESH_MS, normaliseDays } from "./rules";
import { accessTokenForSync } from "./oauth-data";
import { hackatimeLinkEnabled, hackatimeOAuthConfig, HACKATIME_CONSENT_VERSION } from "./oauth";

export type SyncResult =
  | { ok: true; days: number; flagged: number }
  | { ok: false; code: "not-linked" | "banned" | "rate-limited" | HackatimeErrorCode; retryAt?: Date };

function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function totalsForWindow(rows: readonly DailyRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.name, (totals.get(row.name) ?? 0) + row.seconds);
  return totals;
}

// The overlap rule of normaliseDays (rules.ts) for hours already stored: on each day, the Hackatime projects mapped to one LOADOUT
// project keep only the largest value. Without it the dropped hours would count until the next sync rebuilds the window.
async function dropOverlappingDays(tx: Prisma.TransactionClient, personId: string, projectId: string): Promise<void> {
  const mapped = await tx.hackatimeProject.findMany({ where: { personId, projectId }, select: { name: true } });
  const stored = await tx.hoursDay.findMany({
    where: { personId, hackatimeName: { in: mapped.map((row) => row.name) } },
    orderBy: [{ day: "asc" }, { seconds: "desc" }, { hackatimeName: "asc" }],
    select: { id: true, day: true },
  });
  const extra = stored.filter((row, index) => index > 0 && row.day.getTime() === stored[index - 1].day.getTime()).map((row) => row.id);
  if (extra.length > 0) await tx.hoursDay.deleteMany({ where: { id: { in: extra } } });
}

export async function mapProjectNamesInTransaction(
  tx: Prisma.TransactionClient,
  personId: string,
  names: readonly string[],
  projectId: string,
): Promise<{ ok: true; mapped: number } | { ok: false; code: "not-found" | "locked" }> {
  const uniqueNames = [...new Set(names.map((name) => name.trim()))];
  if (
    !hackatimeLinkEnabled() || uniqueNames.length === 0 || uniqueNames.length > 50 ||
    uniqueNames.some((name) => !name || name.length > 200)
  ) return { ok: false, code: "not-found" };
  // The same row a sync locks, so a sync never rebuilds the window from the mapping as it was before this one. NO KEY UPDATE,
  // because the caller may already hold the key lock a new project row takes on its owner.
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR NO KEY UPDATE`;
  const [project, link, rows] = await Promise.all([
    // The owner, or a teammate who accepted: each maps only their own Hackatime projects.
    tx.project.findFirst({ where: { id: projectId, OR: [{ ownerId: personId }, { collaborators: { some: { personId, status: "accepted" } } }], ...NOT_ARCHIVED }, select: { id: true } }),
    tx.hackatimeLink.findUnique({ where: { personId }, select: { accessTokenEncrypted: true, consentedAt: true, consentVersion: true } }),
    tx.hackatimeProject.findMany({ where: { personId, name: { in: uniqueNames } }, select: { id: true, projectId: true, project: { select: { status: true, approvedMinutes: true } } } }),
  ]);
  if (
    !project || !link?.accessTokenEncrypted || !link.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION ||
    rows.length !== uniqueNames.length
  ) return { ok: false, code: "not-found" };
  // A mapping is review evidence, so it stays with a project that is in review or already approved.
  if (rows.some((row) => row.projectId !== projectId && row.project && (isLocked(row.project.status) || row.project.approvedMinutes > 0))) {
    return { ok: false, code: "locked" };
  }

  for (const row of rows) {
    await tx.hackatimeProject.update({ where: { id: row.id }, data: { projectId } });
    await recordAudit(tx, {
      actorId: personId,
      action: "hackatime.map-project",
      targetType: "hackatime-project",
      targetId: row.id,
      reason: "Mapped a Hackatime project to a LOADOUT project",
      before: { projectId: row.projectId },
      after: { projectId },
    });
  }
  await dropOverlappingDays(tx, personId, projectId);
  return { ok: true, mapped: rows.length };
}

// A teammate adds their Hackatime projects to a project they joined. Only while it is open: a submitted ship's time is fixed.
export async function mapTeamProjects(personId: string, names: readonly string[], projectId: string): Promise<{ ok: true; mapped: number } | { ok: false; code: "not-found" | "locked" }> {
  return db().$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: projectId, collaborators: { some: { personId, status: "accepted" } }, ...NOT_ARCHIVED }, select: { status: true } });
    if (!project) return { ok: false, code: "not-found" };
    if (isLocked(project.status)) return { ok: false, code: "locked" };
    return mapProjectNamesInTransaction(tx, personId, names, projectId);
  });
}

// The owner's picker on the project page. The same lock as above: nothing changes while the project is in review or approved,
// and a project with approved hours keeps what it has, because those names are the evidence for hours already counted.
export async function setProjectHackatime(personId: string, projectId: string, names: readonly string[]): Promise<{ ok: true; added: number; removed: number } | { ok: false; code: "not-found" | "locked" }> {
  const wanted = new Set(names.map((name) => name.trim()).filter(Boolean));
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR NO KEY UPDATE`;
    const project = await tx.project.findFirst({ where: { id: projectId, ownerId: personId, ...NOT_ARCHIVED }, select: { status: true, approvedMinutes: true } });
    if (!project) return { ok: false, code: "not-found" };
    if (isLocked(project.status)) return { ok: false, code: "locked" };
    const current = await tx.hackatimeProject.findMany({ where: { personId, projectId }, select: { id: true, name: true } });
    const drop = current.filter((row) => !wanted.has(row.name));
    const add = [...wanted].filter((name) => !current.some((row) => row.name === name));
    if (drop.length > 0 && project.approvedMinutes > 0) return { ok: false, code: "locked" };
    // Adding first: it is the step that can refuse, and it writes nothing when it does.
    if (add.length > 0) {
      const mapped = await mapProjectNamesInTransaction(tx, personId, add, projectId);
      if (!mapped.ok) return mapped;
    }
    for (const row of drop) {
      await tx.hackatimeProject.update({ where: { id: row.id }, data: { projectId: null } });
      await recordAudit(tx, {
        actorId: personId,
        action: "hackatime.unmap-project",
        targetType: "hackatime-project",
        targetId: row.id,
        reason: "Removed a Hackatime project from a LOADOUT project",
        before: { projectId },
        after: { projectId: null },
      });
    }
    return { ok: true, added: add.length, removed: drop.length };
  });
}

export type ProjectCodingTime = {
  /** New projects can be added: the link is on and was consented to. */
  connected: boolean;
  /** The figures did not come from a live Hackatime connection. */
  sample: boolean;
  totalHours: number;
  projects: { name: string; hours: number; here: boolean; elsewhere: string | null }[];
};

const tenths = (seconds: number) => Math.round(seconds / 360) / 10;

export async function projectCodingTime(personId: string, projectId: string): Promise<ProjectCodingTime> {
  const [link, rows] = await Promise.all([
    db().hackatimeLink.findUnique({ where: { personId }, select: { hackatimeUserId: true, consentedAt: true, consentVersion: true } }),
    db().hackatimeProject.findMany({ where: { personId }, orderBy: [{ totalSeconds: "desc" }, { name: "asc" }], select: { name: true, totalSeconds: true, projectId: true, project: { select: { title: true } } } }),
  ]);
  const enabled = hackatimeLinkEnabled();
  return {
    connected: enabled && Boolean(link?.consentedAt) && link?.consentVersion === HACKATIME_CONSENT_VERSION,
    sample: rows.length > 0 && (!enabled || link?.hackatimeUserId.startsWith("sample") === true),
    totalHours: tenths(rows.filter((row) => row.projectId === projectId).reduce((sum, row) => sum + row.totalSeconds, 0)),
    projects: rows.map((row) => ({ name: row.name, hours: tenths(row.totalSeconds), here: row.projectId === projectId, elsewhere: row.projectId && row.projectId !== projectId ? (row.project?.title ?? null) : null })),
  };
}

// Project totals and per-day seconds for the window, one account at a time.
async function fetchWindow(
  hackatimeUserId: string,
  from: string,
  to: string,
  token?: string,
): Promise<{ projects: ProjectTotal[]; daily: DailyRow[] }> {
  const deps = token === undefined ? {} : { token };
  const projects = await fetchProjects(hackatimeUserId, deps);
  const daily = await dailySecondsFor(hackatimeUserId, projects.map((p) => p.name), from, to, deps);
  return { projects, daily };
}

export async function syncPerson(personId: string, now: Date): Promise<SyncResult> {
  if (!hackatimeLinkEnabled() || !hackatimeOAuthConfig()) return { ok: false, code: "not-linked" };
  const link = await db().hackatimeLink.findUnique({
    where: { personId },
    select: {
      hackatimeUserId: true,
      accessTokenEncrypted: true,
      refreshTokenEncrypted: true,
      tokenExpiresAt: true,
      consentedAt: true,
      consentVersion: true,
      person: { select: { bannedAt: true } },
    },
  });
  if (!link || !link.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION) return { ok: false, code: "not-linked" };
  if (link.person.bannedAt) return { ok: false, code: "banned" };

  const today = dayKey(now);
  const from = addDays(today, -HISTORY_DAYS);
  const fetched = await Promise.resolve().then(async () => {
    const token = await accessTokenForSync({
      personId,
      hackatimeUserId: link.hackatimeUserId,
      accessTokenEncrypted: link.accessTokenEncrypted,
      refreshTokenEncrypted: link.refreshTokenEncrypted,
      tokenExpiresAt: link.tokenExpiresAt,
    }, now);
    return fetchWindow(link.hackatimeUserId, from, today, token);
  }).then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, code: error instanceof HackatimeApiError ? error.code : ("network" as const) }),
  );
  if (!fetched.ok) {
    // Failures are recorded as a short code. lastSyncAt still moves, so a broken account cannot be hammered by refreshes.
    const { code } = fetched;
    await db().$transaction(async (tx) => {
      // Only the account this sync fetched is marked, so a relink that landed during the fetch keeps its own status.
      await tx.hackatimeLink.updateMany({
        where: { personId, hackatimeUserId: link.hackatimeUserId },
        data: { lastSyncAt: now, lastStatus: code === "rate_limited" ? "rate-limited" : "error", lastError: code },
      });
      await recordAudit(tx, {
        actorId: personId,
        action: "hackatime.sync",
        targetType: "person",
        targetId: personId,
        reason: "Hackatime sync failed",
        after: { code },
      });
    });
    return { ok: false, code };
  }
  const { projects, daily } = fetched.value;
  const totals = totalsForWindow(daily);

  const written = await db().$transaction(async (tx) => {
    // The fetch used the account the link pointed at when the sync began. A relink takes the Person row lock too, so the link is
    // read again under that lock, and rows fetched for an account that is no longer linked are never written.
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
    const current = await tx.hackatimeLink.findUnique({ where: { personId }, select: { hackatimeUserId: true } });
    if (current?.hackatimeUserId !== link.hackatimeUserId) return null;
    // The mapping decides which overlapping hours count, so it is read under the same lock that a new mapping takes.
    const mapped = await tx.hackatimeProject.findMany({ where: { personId }, select: { name: true, projectId: true } });
    const projectByName = new Map(mapped.map((m) => [m.name, m.projectId]));
    const { rows, flags } = normaliseDays(
      daily.map((r) => ({ day: r.day, name: r.name, seconds: r.seconds, projectId: projectByName.get(r.name) ?? null })),
      now,
    );
    for (const p of projects) {
      await tx.hackatimeProject.upsert({
        where: { personId_name: { personId, name: p.name } },
        create: { personId, name: p.name, totalSeconds: Math.max(0, Math.round(totals.get(p.name) ?? 0)) },
        update: { totalSeconds: Math.max(0, Math.round(totals.get(p.name) ?? 0)) },
      });
    }
    // The 120 day window is rebuilt from the answer, so a day that dropped out of Hackatime is removed too. Rows older than the
    // window are kept as history. A window replace is one short statement, where per-row upserts in one interactive
    // transaction would run into its default timeout.
    await tx.hoursDay.deleteMany({ where: { personId, day: { gte: dayDate(from) } } });
    if (rows.length > 0) {
      await tx.hoursDay.createMany({
        data: rows.map((r) => ({ personId, hackatimeName: r.name, day: dayDate(r.day), seconds: r.seconds, source: "hackatime" })),
      });
    }
    await tx.hackatimeLink.update({
      where: { personId },
      data: { lastSyncAt: now, lastStatus: "ok", lastError: null },
    });
    await recordAudit(tx, {
      actorId: personId,
      action: "hackatime.sync",
      targetType: "person",
      targetId: personId,
      reason: "Synced Hackatime hours",
      after: { days: rows.length, flagged: flags.length, projects: projects.length },
    });
    return { days: rows.length, flagged: flags.length };
  });
  if (!written) return { ok: false, code: "not-linked" };
  return { ok: true, ...written };
}

export async function manualRefresh(personId: string, now: Date): Promise<SyncResult> {
  const link = await db().hackatimeLink.findUnique({ where: { personId }, select: { lastSyncAt: true } });
  const allowed = canManualRefresh(link?.lastSyncAt ?? null, now);
  if (!allowed.ok) return { ok: false, code: "rate-limited", retryAt: allowed.retryAt };
  if (link) {
    // lastSyncAt is written only once a sync ends, so the slot is claimed first: of two refreshes that read the same value, only
    // the one whose update still finds it runs.
    const claimed = await db().hackatimeLink.updateMany({ where: { personId, lastSyncAt: link.lastSyncAt }, data: { lastSyncAt: now } });
    if (claimed.count === 0) return { ok: false, code: "rate-limited", retryAt: new Date(now.getTime() + MANUAL_REFRESH_MS) };
  }
  return syncPerson(personId, now);
}

export async function listLinkedPersonIds(): Promise<string[]> {
  if (!hackatimeLinkEnabled() || !hackatimeOAuthConfig()) return [];
  const rows = await db().hackatimeLink.findMany({
    where: {
      consentedAt: { not: null },
      consentVersion: HACKATIME_CONSENT_VERSION,
      accessTokenEncrypted: { not: null },
      person: { bannedAt: null },
    },
    select: { personId: true },
    orderBy: { linkedAt: "asc" },
  });
  return rows.map((r) => r.personId);
}
