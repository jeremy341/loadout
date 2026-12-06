// Team role writes shared by the owner-only action files (app/actions-people.ts and app/actions-roles.ts).
// This is a plain server module on purpose, NOT a "use server" file. setTeamPerms takes the caller's AdminAccess as an argument, so
// if it were exported from a server-action file the client could post it directly with a forged access object and grant roles.
// Callers must already have passed requirePage("owner") and pass the access it returned.
import { checkReason } from "@/lib/platform/audit";
import type { AdminAccess } from "./roles";
import { peopleStore, persistTeamRoleChange } from "./sample/people-data";
import { personKeyFor } from "./sample/role-grants";

const actor = (access: AdminAccess): string => access.session.name;

// One entry of the team log: who changed, what they are called, the permissions before and after, and the label the log shows.
// reason is the written reason for the audit row; a short one or none falls back to the standing team-change reason.
export type TeamLogEntry = Readonly<{ slackId: string; name: string; label: string; before: string[]; after: string[]; reason?: string }>;

// A request to give someone exactly these permissions. An empty list removes them from the team.
export type TeamChange = Readonly<{ slackId: string; name: string; permissions: string[]; label: string; reason?: string }>;

export async function recordTeamChange(access: AdminAccess, entry: TeamLogEntry): Promise<void> {
  const { slackId, name, label, before, after } = entry;
  // A per-write stamp, not the sample module's single NOW: two writes in the same process must be orderable so a revocation
  // newer than a grant wins. The overlay is keyed by the person's stable email, never by a display-name slug. When a database is
  // configured the persistence lookup resolves the actual Person, so a real handle resolves to that person's email; the local
  // test-account map is the fallback for sample-only development.
  const fallbackKey = personKeyFor(slackId);
  // The persisted grant and its audit row must carry a written reason of at least ten characters, like every other staff write.
  // Several buttons pass a short label or nothing, so those fall back to the standing team-change reason.
  const checked = checkReason(entry.reason ?? "");
  const auditReason = checked.ok ? checked.reason : "Team role change from the Admins page.";
  const person = await persistTeamRoleChange({ personKey: fallbackKey, before, after, actorId: actor(access), reason: auditReason, action: "team.role.change" });
  // Log the stable Person id where there is one. The overlay is keyed by it; the email remains the fallback in sample-only
  // development, where no Person row exists. A display name or handle is never the key.
  const personKey = person?.id ?? fallbackKey;
  peopleStore.nextLogId += 1;
  peopleStore.log.unshift({
    id: peopleStore.nextLogId,
    source: "audit",
    slack_id: slackId,
    person_key: personKey,
    name,
    action: label,
    before,
    after,
    actor: actor(access),
    reason: auditReason,
    created_at: new Date().toISOString(),
  });
}

// Writes the admins row. A row with no permissions is no row.
function storeAdmin(access: AdminAccess, entry: TeamLogEntry, existing: { added_by?: string; created_at?: string } | undefined) {
  const { slackId, name, after } = entry;
  if (after.length === 0) {
    peopleStore.admins.delete(slackId);
    return;
  }
  peopleStore.admins.set(slackId, {
    slack_id: slackId,
    name,
    permissions: after,
    added_by: existing?.added_by || actor(access),
    created_at: existing?.created_at || new Date().toISOString(),
  });
}

// Writes the admins row, logs the change and persists it to RoleGrant with an audit row.
export async function setTeamPerms(access: AdminAccess, change: TeamChange): Promise<void> {
  const existing = peopleStore.admins.get(change.slackId);
  const entry: TeamLogEntry = {
    slackId: change.slackId,
    name: change.name || existing?.name || change.slackId,
    label: change.label,
    before: existing?.permissions ?? [],
    after: [...new Set(change.permissions)],
    reason: change.reason,
  };
  storeAdmin(access, entry, existing);
  await recordTeamChange(access, entry);
}
