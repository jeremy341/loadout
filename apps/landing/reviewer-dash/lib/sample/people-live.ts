// Real builder accounts for the Builders pages. The moderation, order, report and project rows carry the Person id (a cuid), while the
// sample builders of ./people-data.ts are u-<handle>. The builder page used to know only the sample ones, so every link for a real
// person ended in a 404. These functions read the account by the same keys the moderation actions already accept (builderTarget in
// app/actions-people.ts and impersonate.ts): the Person id, or the lower-case handle with an optional u- prefix.
//
// Nothing here writes. With no database configured, account lookups are empty so sample builders keep working. Read failures propagate
// instead of making a broken database look like an empty list or a missing account. A real person's projects are the ships the review
// desk holds (lib/real.ts); the builder page and list read the projects themselves (builderProjects), drafts included.
import { birthdayOf } from "@/lib/platform/birthday";
import { databaseConfigured, db } from "@/lib/platform/db";
import type { ProjectRow, UserRow } from "../db";

// The most accounts one unpaged read returns (the search tools). The Builders page reads by page instead.
export const LIVE_PLAYER_LIMIT = 300;

const KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export type AccountKey = { id: string; handle: string };

// The id and handle to look an account up by, from the address segment. Anything with other characters is not an account key.
export function accountKey(raw: string): AccountKey | null {
  const key = raw.trim();
  if (!KEY_RE.test(key)) return null;
  return { id: key, handle: key.toLowerCase().replace(/^u-/, "") };
}

export type AccountRecord = {
  id: string;
  displayName: string;
  email: string | null;
  handle: string | null;
  slackId: string | null;
  createdAt: Date;
  birthday: Date | null;
  sealedBirthday?: string | null;
};

// The desk's builder row for an account. Personal details a final reviewer is shielded from (legal name, address) are not read at all.
export function accountToUserRow(account: AccountRecord): UserRow {
  return {
    id: account.id,
    oauth_provider: "loadout",
    oauth_id: account.id,
    display_name: account.displayName,
    real_name: "",
    first_name: "",
    last_name: "",
    email: account.email,
    avatar_url: null,
    skin: "",
    slack_id: account.slackId,
    pixels: 0,
    created_at: account.createdAt.toISOString(),
    birthday: birthdayOf(account)?.toISOString().slice(0, 10) ?? null,
    address_line1: "",
    address_line2: "",
    address_city: "",
    address_state: "",
    address_country: "",
    address_postal: "",
  };
}

const SELECT = { id: true, displayName: true, email: true, handle: true, slackId: true, createdAt: true, birthday: true, sealedBirthday: true } as const;

// The account an address segment names, or null when the key is invalid or no account exists.
export async function liveAccount(raw: string): Promise<UserRow | null> {
  const key = accountKey(raw);
  if (!key || !databaseConfigured()) return null;
  const found = await db().person.findFirst({ where: { OR: [{ id: key.id }, { handle: key.handle }] }, select: SELECT });
  return found ? accountToUserRow(found) : null;
}

const matching = (needle: string) =>
  needle ? { OR: [{ displayName: { contains: needle, mode: "insensitive" as const } }, { handle: { contains: needle, mode: "insensitive" as const } }] } : undefined;

// `ids`, when given, keeps only those accounts (the list's "Banned only").
const among = (needle: string, ids?: readonly string[]) => (ids ? { ...matching(needle), id: { in: [...ids] } } : matching(needle));

export async function countLiveAccounts(needle: string, ids?: readonly string[]): Promise<number> {
  return databaseConfigured() ? db().person.count({ where: among(needle, ids) }) : 0;
}

// Accounts for the list, newest first, narrowed by the search words when there are any.
export async function listLiveAccounts(needle: string, range: { skip?: number; take?: number; ids?: readonly string[] } = {}): Promise<UserRow[]> {
  if (!databaseConfigured()) return [];
  const rows = await db().person.findMany({
    where: among(needle, range.ids),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: range.skip ?? 0,
    take: range.take ?? LIVE_PLAYER_LIMIT,
    select: SELECT,
  });
  return rows.map(accountToUserRow);
}

// The handle only (the MCP search: a display name is a legal name until changed), with % and _ read as themselves.
const named = (needle: string) => ({ handle: { contains: needle.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const } });

export async function countAccountsByName(needle: string): Promise<number> {
  return databaseConfigured() ? db().person.count({ where: named(needle) }) : 0;
}

export async function listAccountsByName(needle: string, take: number): Promise<UserRow[]> {
  if (!databaseConfigured()) return [];
  const rows = await db().person.findMany({ where: named(needle), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: SELECT });
  return rows.map(accountToUserRow);
}

// The ships the desk holds, grouped by owner. A read failure propagates so a broken query is not shown as zero projects.
export async function liveProjectsByOwner(): Promise<Map<string, ProjectRow[]>> {
  const byOwner = new Map<string, ProjectRow[]>();
  // Imported here so the pure helpers above load without the review desk's data layer (the unit tests rely on that).
  const { loadReal } = await import("../real");
  for (const project of (await loadReal()).projects) {
    const list = byOwner.get(project.user_id) ?? [];
    list.push(project);
    byOwner.set(project.user_id, list);
  }
  return byOwner;
}

// What a builder's page lists for each project. on_desk: the ship has a staff page at /projects/<id>; a draft does not.
export type BuilderProject = Pick<ProjectRow, "id" | "name" | "status" | "description" | "repo_url" | "demo_url" | "hackatime_projects" | "created_at" | "approved_hours"> & {
  on_desk: boolean;
  teammate: boolean;
};

// The projects a person owns or has joined, drafts included: the desk's ships alone would show a builder with drafts as having none.
const ofPeople = (ids: readonly string[]) => ({
  OR: [{ ownerId: { in: [...ids] } }, { collaborators: { some: { personId: { in: [...ids] }, status: "accepted" } } }],
});

export async function builderProjects(personId: string): Promise<BuilderProject[]> {
  if (!databaseConfigured()) return [];
  const { DESK_STATUSES } = await import("@/lib/platform/review-data");
  const { reviewStatusOf } = await import("../real");
  const onDesk: readonly string[] = DESK_STATUSES;
  const rows = await db().project.findMany({
    where: ofPeople([personId]),
    orderBy: [{ createdAt: "desc" }, { seq: "desc" }],
    select: { seq: true, title: true, status: true, ownerId: true, description: true, repoUrl: true, demoUrl: true, createdAt: true, approvedMinutes: true, archivedAt: true, rejectedAt: true },
  });
  return rows.map((row) => ({
    id: row.seq,
    name: row.title,
    status: reviewStatusOf(row.status),
    description: row.description ?? "",
    repo_url: row.repoUrl ?? "",
    demo_url: row.demoUrl ?? "",
    hackatime_projects: [],
    created_at: row.createdAt.toISOString(),
    approved_hours: row.status === "approved" ? row.approvedMinutes / 60 : null,
    on_desk: onDesk.includes(row.status) || row.archivedAt !== null || row.rejectedAt !== null,
    teammate: row.ownerId !== personId,
  }));
}

// How many projects each of these people owns or has joined, for the Builders list.
export async function countBuilderProjects(personIds: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (personIds.length === 0 || !databaseConfigured()) return counts;
  const wanted = new Set(personIds);
  const rows = await db().project.findMany({
    where: ofPeople(personIds),
    select: { ownerId: true, collaborators: { where: { status: "accepted" }, select: { personId: true } } },
  });
  for (const row of rows) {
    for (const id of new Set([row.ownerId, ...row.collaborators.map((member) => member.personId)])) {
      if (wanted.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

// The fields a project search reads: the title and number it matches on, and the kind and status the evidence check uses.
export type SearchShip = Pick<ProjectRow, "id" | "name" | "kind" | "status" | "assigned_reviewer_slack_id" | "assigned_at" | "shipped_at">;

// The builders behind the searched ships, by account id: their handle and display name, for the search's labels.
export async function searchMakers(ids: readonly string[]): Promise<Map<string, { handle: string; name: string }>> {
  if (!databaseConfigured() || ids.length === 0) return new Map();
  const { staffPeople } = await import("../real");
  return staffPeople(ids);
}

// The same ships as liveProjectsByOwner, in the same order and grouped the same way, read with a few columns instead of a full
// snapshot (journals, collaborators, grants). The only names read are the reserving reviewers', for the reservation rule. A search runs on every keystroke, so it must not load the whole desk.
// The query's ordering and status filter are the ones listDeskShips uses; lib/real.ts maps the status and kind the same way.
export async function searchShipsByOwner(): Promise<Map<string, SearchShip[]>> {
  const { DESK_STATUSES } = await import("@/lib/platform/review-data");
  const { kindOfTrack } = await import("@/lib/platform/review-decisions");
  const { assignmentView } = await import("@/lib/platform/review-data");
  const { reviewStatusOf, staffPeople } = await import("../real");
  const rows = await db().project.findMany({
    where: { OR: [{ status: { in: [...DESK_STATUSES] } }, { archivedAt: { not: null } }, { rejectedAt: { not: null } }] },
    select: { seq: true, title: true, track: true, status: true, ownerId: true, assignedTo: true, assignmentRemindedAt: true, reshippedAt: true, submittedAt: true },
    orderBy: [{ firstShippedAt: "asc" }, { submittedAt: "asc" }, { seq: "asc" }],
  });
  const assignees = await staffPeople([...new Set(rows.flatMap((row) => (row.assignedTo ? [row.assignedTo] : [])))]);
  const now = new Date();
  const byOwner = new Map<string, SearchShip[]>();
  for (const row of rows) {
    const list = byOwner.get(row.ownerId) ?? [];
    // The reservation fields, filled as lib/real.ts projectRow fills them for the queue and the review page.
    const reserved = row.assignedTo && (assignmentView(row, now).locked || row.status === "needs-changes");
    list.push({
      id: row.seq,
      name: row.title,
      kind: kindOfTrack(row.track),
      status: reviewStatusOf(row.status),
      assigned_reviewer_slack_id: reserved ? (assignees.get(row.assignedTo!)?.handle ?? row.assignedTo!) : "",
      assigned_at: row.reshippedAt?.toISOString() ?? null,
      shipped_at: (row.reshippedAt ?? row.submittedAt)?.toISOString() ?? null,
    });
    byOwner.set(row.ownerId, list);
  }
  return byOwner;
}
