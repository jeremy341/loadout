// Plain server module: actions pass authenticated AdminAccess only after requirePage("owner").
import { checkReason } from "@/lib/platform/audit";
import { databaseConfigured } from "@/lib/platform/db";
import { ownerEmails } from "@/lib/platform/session";
import type { AdminAccess } from "./roles";
import {
  DEFAULT_TEAM_CHANGE_REASON,
  peopleStore,
  persistTeamRoleChange,
  readTeamRoleTarget,
  type PersistedTeamRoleChange,
  type TeamRoleTarget,
} from "./sample/people-data";
import { emailForHandle, personKeyFor, roleKeysForLog, sampleStaffEnabled, toPixlPermissions } from "./sample/role-grants";

const actorId = (access: AdminAccess): string => access.session.personId;
const actorName = (access: AdminAccess): string => access.session.name;

export type TeamLogEntry = Readonly<{
  slackId: string;
  name: string;
  label: string;
  before: string[];
  after: string[];
  reason?: string;
}>;

export type TeamPermissionUpdate = (permissions: readonly string[]) => readonly string[];

export type TeamChange = Readonly<{
  slackId: string;
  name: string;
  permissions?: string[];
  update?: TeamPermissionUpdate;
  label: string;
  reason?: string;
}>;

type ChangeRequest = Omit<TeamLogEntry, "before" | "after"> & { update: TeamPermissionUpdate };
type SampleLogWrite = {
  access: AdminAccess;
  request: ChangeRequest;
  saved: PersistedTeamRoleChange | null;
  before: string[];
  after: string[];
  name: string;
  reason: string;
};

function normalizedPermissions(values: readonly string[]): string[] {
  return toPixlPermissions(roleKeysForLog(values));
}

function samplePermissions(slackId: string): string[] {
  const permissions = peopleStore.admins.get(slackId)?.permissions ?? [];
  return normalizedPermissions([
    ...permissions,
    ...(peopleStore.helpers.has(slackId) ? ["helper"] : []),
    ...(peopleStore.fulfillers.has(slackId) ? ["fulfiller"] : []),
  ]);
}

function sampleName(slackId: string, requestedName: string): string {
  return requestedName || peopleStore.admins.get(slackId)?.name || slackId;
}

function saveSampleRoster(
  access: AdminAccess,
  slackId: string,
  name: string,
  permissions: readonly string[],
): void {
  const existing = peopleStore.admins.get(slackId);
  const adminPermissions = permissions.filter((permission) => permission !== "helper" && permission !== "fulfiller");
  if (adminPermissions.length === 0) peopleStore.admins.delete(slackId);
  else {
    peopleStore.admins.set(slackId, {
      slack_id: slackId,
      name,
      permissions: [...adminPermissions],
      added_by: existing?.added_by || actorName(access),
      created_at: existing?.created_at || new Date().toISOString(),
    });
  }
  if (permissions.includes("helper")) peopleStore.helpers.set(slackId, { slack_user_id: slackId, created_at: new Date().toISOString() });
  else peopleStore.helpers.delete(slackId);
  if (permissions.includes("fulfiller")) peopleStore.fulfillers.set(slackId, { slack_user_id: slackId, created_at: new Date().toISOString() });
  else peopleStore.fulfillers.delete(slackId);
}

function appendSampleLog({ access, request, saved, before, after, name, reason }: SampleLogWrite): void {
  if (before.length === after.length && before.every((permission, index) => permission === after[index])) return;
  peopleStore.nextLogId += 1;
  peopleStore.log.unshift({
    id: peopleStore.nextLogId,
    ...(saved?.auditId ? { audit_id: saved.auditId } : {}),
    source: "audit",
    slack_id: request.slackId,
    person_key: saved?.id ?? personKeyFor(request.slackId),
    name,
    action: request.label,
    before,
    after,
    actor: actorName(access),
    reason,
    created_at: new Date().toISOString(),
  });
}

function auditReason(raw: string | undefined): string {
  const checked = checkReason(raw ?? "");
  return checked.ok ? checked.reason : DEFAULT_TEAM_CHANGE_REASON;
}

// No account answers to the handle the owner typed: a typo, or someone who has not signed in yet.
export class TeamTargetMissing extends Error {}

async function saveTeamChange(access: AdminAccess, request: ChangeRequest): Promise<void> {
  const slackId = request.slackId.trim();
  if (!slackId) throw new Error("A team target is required.");
  const sampleMode = sampleStaffEnabled();
  const reason = auditReason(request.reason);
  let saved: PersistedTeamRoleChange | null = null;
  if (databaseConfigured()) {
    saved = await persistTeamRoleChange({
      personKey: personKeyFor(slackId),
      update: request.update,
      actorId: actorId(access),
      reason,
      action: "team.role.change",
    });
  }
  if (!saved && !sampleMode) {
    if (databaseConfigured()) throw new TeamTargetMissing("Team target not found in the database.");
    throw new Error("Database is not configured for staff changes.");
  }
  const before = saved?.before ?? samplePermissions(slackId);
  const after = saved?.after ?? normalizedPermissions(request.update([...before]));
  if (sampleMode) {
    const name = saved?.displayName ?? sampleName(slackId, request.name);
    saveSampleRoster(access, slackId, name, after);
    appendSampleLog({ access, request, saved, before, after, name, reason });
  }
}

export async function getTeamRoleTarget(slackId: string): Promise<TeamRoleTarget | null> {
  const key = slackId.trim();
  if (!key) return null;
  if (databaseConfigured()) {
    const target = await readTeamRoleTarget(personKeyFor(key));
    if (target) return target;
  }
  if (!sampleStaffEnabled()) return null;
  const permissions = samplePermissions(key);
  if (permissions.length === 0) return null;
  return {
    id: personKeyFor(key),
    email: emailForHandle(key) ?? (key.includes("@") ? key.toLowerCase() : ""),
    displayName: sampleName(key, ""),
    handle: key,
    slackId: key,
    permissions,
  };
}

export async function isOwnerTarget(slackId: string): Promise<boolean> {
  const target = await getTeamRoleTarget(slackId);
  const email = target?.email ?? emailForHandle(slackId) ?? slackId;
  const owners = new Set(ownerEmails().map((value) => value.trim().toLowerCase()));
  return owners.has(email.trim().toLowerCase());
}

export async function setTeamPerms(access: AdminAccess, change: TeamChange): Promise<void> {
  const update = change.update ?? (() => change.permissions ?? []);
  await saveTeamChange(access, {
    slackId: change.slackId,
    name: change.name,
    label: change.label,
    reason: change.reason,
    update,
  });
}

export function rememberTeamChange(access: AdminAccess, entry: TeamLogEntry, saved: PersistedTeamRoleChange): void {
  if (!sampleStaffEnabled()) return;
  const request: ChangeRequest = {
    slackId: entry.slackId,
    name: entry.name,
    label: entry.label,
    reason: entry.reason,
    update: () => entry.after,
  };
  const name = saved.displayName || entry.name;
  saveSampleRoster(access, entry.slackId, name, saved.after);
  appendSampleLog({ access, request, saved, before: saved.before, after: saved.after, name, reason: auditReason(entry.reason) });
}
