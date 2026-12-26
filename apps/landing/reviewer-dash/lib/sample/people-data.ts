// Sample rows for the People pages use Pixl's shapes. Staff samples are gated to local/sample mode; in production this module
// refreshes the roster projection from Person, RoleGrant and AuditEvent records for the legacy synchronous page readers.
import { PLAYERS, STAFF_PROJECTS, TEAM, type StaffProject } from "@/lib/reviewer/people";
import { FULFILLERS } from "@/lib/reviewer/fulfilment";
import { REVIEWERS } from "@/lib/platform/review";
import { databaseConfigured, db } from "@/lib/platform/db";
import { checkReason, recordAudit } from "@/lib/platform/audit";
import { teamAccessChanged } from "@/lib/platform/notices";
import { ownerEmails } from "@/lib/platform/session";
import { SPONSOR_ROLE } from "@/lib/platform/sponsor-login";
import { Prisma } from "@/lib/generated/prisma/client";
import { emailForHandle, handleForEmail, roleDelta, roleKeysForLog, sampleStaffEnabled, toPixlPermissions } from "./role-grants";
import type { AdminRow, JournalRow, ProjectRow, UserRow } from "../db";
import { SECOND_PASS, REVIEW, NO_REVIEW, REVIEW_HARDWARE_ONLY, REVIEW_SOFTWARE_ONLY, EDIT_SUBMISSION, FRAUD_REVIEW } from "../roles";
import { STAFF_ROLES } from "@/lib/reviewer/access";
import { JOURNALS, PROJECTS, ensureUser, iso, userIdFor } from "./index";


// ---- Builders (the "players" of Pixl) ----

export type PlayerRow = UserRow;

// Edits made from the player page (name, email), kept in memory only.
const EDITS_KEY = "__loadoutReviewerPlayerEdits";
const editRoot = globalThis as unknown as Record<string, Map<string, Partial<UserRow>> | undefined>;
export const playerEdits: Map<string, Partial<UserRow>> = (editRoot[EDITS_KEY] ??= new Map());

let playersCache: PlayerRow[] | null = null;
export function playerRows(): PlayerRow[] {
  const base = (playersCache ??= PLAYERS.map((player) => {
    const user = ensureUser(player.handle);
    const hours = Object.values(player.approved).reduce((sum, value) => sum + value, 0);
    // Ore is 10 per approved hour; the Pixl "pixels" column carries it.
    return { ...user, created_at: iso(player.joinedDaysAgo * 24), pixels: hours * 10 };
  }));
  return base.map((row) => ({ ...row, ...(playerEdits.get(row.id) ?? {}) }));
}

export const playerById = (id: string): PlayerRow | null => playerRows().find((row) => row.id === id) ?? null;

// ---- Projects that have no ship yet (drafts, logging) and the ones staff removed ----

function draftRow(project: StaffProject): ProjectRow {
  const removal = project.removal;
  return {
    id: project.number,
    user_id: userIdFor(project.owner),
    name: project.title,
    description: project.summary,
    repo_url: project.source ? `https://${project.source}` : null,
    demo_url: null,
    hackatime_projects: project.hackatime,
    hackatime_seconds: project.loggedMinutes * 60,
    status: "draft",
    review_note: "",
    review_note_by: "",
    approved_hours: null,
    prior_approved_hours: 0,
    image_url: "",
    level: 1,
    project_type: null,
    is_game: false,
    kind: project.kind,
    needs_funding: project.kind === "hardware",
    funding_usd: project.kind === "hardware" ? 40 : 0,
    funding_deducted_px: 0,
    bom_url: "",
    cart_screenshot_urls: [],
    used_ai: false,
    ai_notes: "",
    ai_review_status: "",
    ai_review_started_at: null,
    ai_review_summary: "",
    ai_review_findings: null,
    ai_review_error: "",
    is_update: false,
    update_notes: "",
    ship_note: "",
    other_ysws: false,
    other_ysws_notes: "",
    system_note: "",
    imported_ysws_entry_id: null,
    imported_from_ysws: null,
    imported_ysws_hours: null,
    imported_ysws_approved_at: null,
    archived_at: removal?.kind === "archived" ? iso(removal.hoursAgo) : null,
    rejected_at: removal?.kind === "rejected" ? iso(removal.hoursAgo) : null,
    reject_reason: removal?.kind === "rejected" ? removal.reason : "",
    reject_by: removal?.kind === "rejected" ? removal.by : "",
    banned_at: removal?.kind === "banned" ? iso(removal.hoursAgo) : null,
    ban_reason: removal?.kind === "banned" ? removal.reason : "",
    ban_by: removal?.kind === "banned" ? removal.by : "",
    journal_share_token: null,
    reviewing_by: "",
    reviewing_at: null,
    first_pass_by: "",
    first_pass_at: null,
    first_pass_note: "",
    first_pass_hours: null,
    first_pass_verdict: null,
    second_pass_by: "",
    second_pass_at: null,
    second_pass_note: "",
    second_pass_hours: null,
    second_pass_verdict: null,
    shipped_at: null,
    first_shipped_at: null,
    created_at: iso(project.createdHoursAgo),
    sidequest_id: null,
    trial_prize_order_id: null,
    eligibility_attested: true,
    is_peak: false,
    robert_project_id: null,
    robert_submitted_at: null,
    robert_trust_score: null,
    robert_note: null,
    robert_reviewed_at: null,
    robert_state: null,
    robert_outcome: null,
    robert_outcome_at: null,
    robert_error: "",
    airtable_record_id: null,
    second_pass_telescreen_checked: false,
    second_pass_hours_deflated: false,
    second_pass_heartbeats_added: false,
    hours_extended_since: null,
    hours_extended_by: "",
    hours_extended_note: "",
    deflation_reason: "",
    hours_deflated_at: null,
    hours_deflated_by: "",
    hold_at: null,
    hold_by: "",
    hold_reason: "",
    assigned_reviewer_slack_id: "",
    assigned_at: null,
    assignment_reminded_at: null,
    spot_checked_at: null,
    spot_checked_by: "",
    review_draft: null,
    review_draft_by: "",
    review_draft_at: null,
  };
}

// The review area's PROJECTS and JOURNALS hold the ships only. The unfinished projects are added to the same arrays once per
// process (nothing in the queues reads a draft), so getProject and the lists find them.
export function addUnshippedProjects(): void {
  const seen = new Set(PROJECTS.map((row) => row.id));
  let journalId = 100_000;
  for (const project of STAFF_PROJECTS) {
    if (project.shipId) continue;
    ensureUser(project.owner);
    if (seen.has(project.number)) continue;
    PROJECTS.push(draftRow(project));
    seen.add(project.number);
    project.journals.forEach((entry, index) => {
      journalId += 1;
      const row: JournalRow = {
        id: journalId,
        project_id: project.number,
        user_id: userIdFor(project.owner),
        title: `Entry ${project.journals.length - index}`,
        content: entry.text,
        hours: entry.minutes / 60,
        approved_hours: null,
        deflation_reason: null,
        created_at: iso(project.lastActiveHoursAgo + index * 24),
        edited_at: null,
      };
      if (!JOURNALS.some((j) => j.id === row.id)) JOURNALS.push(row);
    });
  }
}

// ---- The team ----

export interface TeamLogRow {
  id: number | string;
  audit_id?: string;
  source: "audit" | "legacy";
  slack_id: string;
  // Stable person key (email) used by the access overlay; absent on seeded legacy rows.
  person_key?: string;
  name: string;
  action: string;
  before: string[];
  after: string[];
  actor: string;
  reason: string;
  created_at: string;
}

export interface HelperRowSample {
  slack_user_id: string;
  created_at: string;
}

export interface PayoutSettings {
  approvedPixels: number;
  needsChangesPixels: number;
  updatedBy: string;
  updatedAt: string;
}

interface PeopleStore {
  admins: Map<string, AdminRow>;
  helpers: Map<string, HelperRowSample>;
  fulfillers: Map<string, HelperRowSample>;
  log: TeamLogRow[];
  payout: PayoutSettings;
  nextLogId: number;
}

const KEY = "__loadoutReviewerPeopleStore";
const root = globalThis as unknown as Record<string, PeopleStore | undefined>;

function seedStore(): PeopleStore {
  const admins = new Map<string, AdminRow>();
  for (const member of TEAM) {
    const reviewer = REVIEWERS.find((item) => item.handle === member.handle);
    const isOwner = member.roles.includes("owner");
    const permissions: string[] = [];
    if (member.roles.includes("reviewer")) permissions.push(REVIEW);
    for (const marker of member.markers) {
      if (marker === "second_pass") permissions.push(SECOND_PASS);
      else if (marker === "reviewer_hardware_only") permissions.push(REVIEW_HARDWARE_ONLY);
      else if (marker === "reviewer_software_only") permissions.push(REVIEW_SOFTWARE_ONLY);
      else if (marker === "no_review") permissions.push(NO_REVIEW);
    }
    if (member.handle === "lintel") permissions.push(EDIT_SUBMISSION, FRAUD_REVIEW);
    if (!isOwner && !reviewer && permissions.length === 0) continue;
    if (isOwner && permissions.length === 0) continue;
    admins.set(member.handle, {
      slack_id: member.handle,
      name: member.handle,
      permissions,
      added_by: "ironlark",
      created_at: iso((member.sinceDaysAgo ?? 100) * 24),
    });
  }
  const helpers = new Map<string, HelperRowSample>();
  const fulfillers = new Map<string, HelperRowSample>();
  for (const member of TEAM) {
    if (member.roles.includes("helper")) helpers.set(member.handle, { slack_user_id: member.handle, created_at: iso((member.sinceDaysAgo ?? 30) * 24) });
  }
  FULFILLERS.forEach((fulfiller, index) => fulfillers.set(fulfiller.id, { slack_user_id: fulfiller.id, created_at: iso((90 - index * 17) * 24) }));
  const log: TeamLogRow[] = [];
  let id = 0;
  const entry = (handle: string, action: string, before: string[], after: string[], daysAgo: number, reason = "", actor = "ironlark") => {
    id += 1;
    log.push({ id, source: "audit", slack_id: handle, name: handle, action, before, after, actor, reason, created_at: iso(daysAgo * 24) });
  };
  entry("bellwether", "added", [], [REVIEW], 96);
  entry("bellwether", "updated", [REVIEW], [REVIEW, SECOND_PASS], 80, "Promoted after the first month.");
  entry("lintel", "added", [], [REVIEW], 58);
  entry("lintel", "updated", [REVIEW], [REVIEW, EDIT_SUBMISSION, FRAUD_REVIEW], 40);
  entry("fenwick", "updated", [REVIEW], [REVIEW, REVIEW_HARDWARE_ONLY], 33, "Hardware reviewer only.");
  entry("lanternfly", "helper added", [], ["helper"], 40);
  entry("wick", "helper added", [], ["helper"], 12);
  entry("deskcrate", "fulfiller added", [], ["fulfiller"], 21, "", "tolliver");
  entry("tolliver", "updated", [], [NO_REVIEW], 9, "Not reviewing while on the budget.", "tolliver");
  log.reverse();
  return {
    admins,
    helpers,
    fulfillers,
    log,
    payout: { approvedPixels: 3, needsChangesPixels: 1, updatedBy: "", updatedAt: iso(24 * 60) },
    nextLogId: id,
  };
}

function emptyStore(): PeopleStore {
  return {
    admins: new Map(),
    helpers: new Map(),
    fulfillers: new Map(),
    log: [],
    payout: { approvedPixels: 0, needsChangesPixels: 0, updatedBy: "", updatedAt: "" },
    nextLogId: 0,
  };
}

export const peopleStore: PeopleStore = sampleStaffEnabled()
  ? (root[KEY] ??= seedStore())
  : (root[KEY] = emptyStore());

export const OWNER_IDS: readonly string[] = [...new Set(ownerEmails().map(handleForEmail))];

// ---- Database-authoritative team changes ----

export const DEFAULT_TEAM_CHANGE_REASON = "Team role change from the Admins page.";

export interface TeamRoleChange {
  personKey: string;
  update: (permissions: readonly string[]) => readonly string[];
  actorId: string;
  reason?: string;
  action?: string;
}

export interface TeamRoleTarget {
  id: string;
  email: string;
  displayName: string;
  handle: string | null;
  slackId: string | null;
  permissions: string[];
}

export interface PersistedTeamRoleChange extends TeamRoleTarget {
  before: string[];
  after: string[];
  auditId: string | null;
}

type TeamPerson = Pick<TeamRoleTarget, "id" | "email" | "displayName" | "handle" | "slackId">;
type TeamTransaction = Prisma.TransactionClient;
type TeamReader = Pick<TeamTransaction, "person" | "roleGrant">;

function teamTarget(person: TeamPerson, roles: readonly string[]): TeamRoleTarget {
  return { ...person, permissions: toPixlPermissions(roles) };
}

export async function readTeamRoleTarget(personKey: string): Promise<TeamRoleTarget | null> {
  const key = personKey.trim();
  if (!databaseConfigured() || !key) return null;
  const person = await findPerson(db(), key);
  if (!person) return null;
  const grants = await db().roleGrant.findMany({ where: { personId: person.id }, select: { role: true } });
  return teamTarget(person, grants.map((grant) => grant.role));
}

async function findPerson(tx: TeamReader, personKey: string): Promise<TeamPerson | null> {
  const key = personKey.trim();
  const select = { id: true, email: true, displayName: true, handle: true, slackId: true } as const;
  const byId = await tx.person.findUnique({ where: { id: key }, select });
  if (byId) return byId;
  const byEmail = await tx.person.findUnique({ where: { email: key.toLowerCase() }, select });
  if (byEmail) return byEmail;
  const byHandle = await tx.person.findUnique({ where: { handle: key }, select });
  if (byHandle) return byHandle;
  // Slack IDs are capitals, and the add forms send what was typed in lower case.
  const bySlackId =
    (await tx.person.findUnique({ where: { slackId: key }, select })) ?? (await tx.person.findUnique({ where: { slackId: key.toUpperCase() }, select }));
  if (bySlackId) return bySlackId;
  const sampleEmail = emailForHandle(key);
  return sampleEmail ? tx.person.findUnique({ where: { email: sampleEmail }, select }) : null;
}

async function lockPerson(tx: TeamTransaction, personId: string): Promise<void> {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`);
}

async function currentPermissions(tx: TeamTransaction, personId: string): Promise<string[]> {
  const grants = await tx.roleGrant.findMany({
    where: { personId },
    select: { role: true },
    orderBy: { role: "asc" },
  });
  return toPixlPermissions(grants.map((grant) => grant.role));
}

async function writeGrantDelta(
  tx: TeamTransaction,
  personId: string,
  delta: ReturnType<typeof roleDelta>,
): Promise<void> {
  // A sponsor guest is a visitor who may hold the handle an owner types: it can lose a role, never gain one.
  if (delta.add.length > 0 && (await tx.roleGrant.findUnique({ where: { personId_role: { personId, role: SPONSOR_ROLE } }, select: { id: true } }))) {
    throw new TeamChangeRefused("That is a sponsor guest account, so it cannot be given a staff role.");
  }
  if (delta.remove.length > 0) {
    await tx.roleGrant.deleteMany({ where: { personId, role: { in: delta.remove } } });
  }
  for (const role of delta.add) {
    await tx.roleGrant.upsert({
      where: { personId_role: { personId, role } },
      create: { personId, role },
      update: {},
    });
  }
}

function auditRoles(permissions: readonly string[]): { roles: string[] } {
  return { roles: roleKeysForLog(permissions).sort() };
}

function checkedTeamReason(reason: string | undefined): string {
  const checked = checkReason(reason ?? "");
  return checked.ok ? checked.reason : DEFAULT_TEAM_CHANGE_REASON;
}

async function applyPersistedTeamChange(tx: TeamTransaction, input: TeamRoleChange): Promise<PersistedTeamRoleChange | null> {
  const person = await findPerson(tx, input.personKey);
  if (!person) return null;
  await lockPerson(tx, person.id);
  const before = await currentPermissions(tx, person.id);
  const after = toPixlPermissions(roleKeysForLog(input.update([...before])));
  const delta = roleDelta(before, after);
  let auditId: string | null = null;
  if (delta.add.length > 0 || delta.remove.length > 0) {
    await writeGrantDelta(tx, person.id, delta);
    const event = await recordAudit(tx, {
      actorId: input.actorId,
      action: input.action ?? "team.role.change",
      targetType: "Person",
      targetId: person.id,
      reason: checkedTeamReason(input.reason),
      before: auditRoles(before),
      after: auditRoles(after),
    });
    auditId = event.id;
  }
  return { ...person, permissions: after, before, after, auditId };
}

// Every writer locks the target Person before reading grants, so competing workers serialize on the same row.
export async function persistTeamRoleChange(input: TeamRoleChange): Promise<PersistedTeamRoleChange | null> {
  if (!databaseConfigured() || !input.personKey.trim()) return null;
  return tellTeamChange(await db().$transaction((tx) => applyPersistedTeamChange(tx, input)), checkedTeamReason(input.reason));
}

// The person whose roles changed hears it, after the change has committed. Nothing is sent when no role moved.
async function tellTeamChange(saved: PersistedTeamRoleChange | null, reason: string): Promise<PersistedTeamRoleChange | null> {
  if (saved?.auditId) {
    const delta = roleDelta(saved.before, saved.after);
    await teamAccessChanged(saved.id, { added: delta.add, removed: delta.remove, reason }, saved.auditId);
  }
  return saved;
}

function auditPermissionList(value: Prisma.JsonValue | null): string[] {
  if (!value || Array.isArray(value) || typeof value !== "object" || !("roles" in value)) return [];
  const roles = value.roles;
  return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === "string") : [];
}

function reverseAuditedDelta(current: readonly string[], before: readonly string[], after: readonly string[]): string[] {
  const delta = roleDelta(before, after);
  const currentRoles = roleKeysForLog(current);
  const restored = currentRoles.filter((role) => !delta.add.includes(role));
  for (const role of delta.remove) if (!restored.includes(role)) restored.push(role);
  return toPixlPermissions(restored);
}

// Why an undo may not go ahead, or null. Asked after the target's row is locked, with the roles as they are and as they would be.
export type UndoCheck = (person: { id: string; email: string }, before: string[], after: string[]) => Promise<string | null>;
export class TeamChangeRefused extends Error {}

async function applyPersistedUndo(tx: TeamTransaction, auditId: string, actorId: string, check?: UndoCheck): Promise<PersistedTeamRoleChange | null> {
  const original = await tx.auditEvent.findUnique({ where: { id: auditId } });
  if (!original || original.action !== "team.role.change" || original.targetType !== "Person") return null;
  const person = await tx.person.findUnique({
    where: { id: original.targetId },
    select: { id: true, email: true, displayName: true, handle: true, slackId: true },
  });
  if (!person) return null;
  await lockPerson(tx, person.id);
  const reason = `Undo team role change ${original.id}`;
  const alreadyUndone = await tx.auditEvent.findFirst({
    where: { action: "team.role.undo", targetType: "Person", targetId: person.id, reason },
    select: { id: true },
  });
  if (alreadyUndone) return null;
  const before = await currentPermissions(tx, person.id);
  const after = reverseAuditedDelta(before, auditPermissionList(original.before), auditPermissionList(original.after));
  const refusal = await check?.(person, before, after);
  if (refusal) throw new TeamChangeRefused(refusal);
  const delta = roleDelta(before, after);
  await writeGrantDelta(tx, person.id, delta);
  const event = await recordAudit(tx, {
    actorId,
    action: "team.role.undo",
    targetType: "Person",
    targetId: person.id,
    reason,
    before: auditRoles(before),
    after: auditRoles(after),
  });
  return { ...person, permissions: after, before, after, auditId: event.id };
}

export async function undoPersistedTeamRoleChange(auditId: string, actorId: string, check?: UndoCheck): Promise<PersistedTeamRoleChange | null> {
  if (!databaseConfigured() || !auditId.trim()) return null;
  const undone = await db().$transaction((tx) => applyPersistedUndo(tx, auditId, actorId, check));
  return tellTeamChange(undone, "An earlier change to your access was undone.");
}

function teamIdentifier(person: TeamPerson): string {
  return person.handle ?? person.slackId ?? person.id;
}

// The team-page keys of the people with these emails, the same keys refreshTeamStoreFromDatabase gives their rows. With the sample
// team on, rows are keyed by sample handle, so the handle is the key; otherwise the database decides (handle, Slack id or Person id).
// Used for the final-reviewer override (LOADOUT_SECOND_PASS_EMAILS), so its badge lands on the right row.
export async function teamKeysForEmails(emails: readonly string[]): Promise<string[]> {
  if (emails.length === 0) return [];
  if (sampleStaffEnabled()) return [...new Set(emails.map(handleForEmail))];
  if (!databaseConfigured()) return [];
  const people = await db().person.findMany({
    where: { email: { in: [...emails] } },
    select: { id: true, email: true, displayName: true, handle: true, slackId: true },
  });
  return people.map(teamIdentifier);
}

// The team-page key of each owner email, so an owner is one row on the team pages, not one under the email and one under their key.
// An owner who has never signed in has no person row yet; the name part of the email stands in until they do.
export async function ownerTeamKeys(emails: readonly string[]): Promise<string[]> {
  if (sampleStaffEnabled() || !databaseConfigured() || emails.length === 0) return [...new Set(emails.map(handleForEmail))];
  const people = await db().person.findMany({
    where: { email: { in: [...emails] } },
    select: { id: true, email: true, displayName: true, handle: true, slackId: true },
  });
  const keys = new Map(people.map((person) => [person.email.toLowerCase(), teamIdentifier(person)]));
  return [...new Set(emails.map((email) => keys.get(email.toLowerCase()) ?? handleForEmail(email)))];
}

// The team-page key of each of these people, the same key teamKeysForEmails and the roster use.
export async function teamKeysForPeople(ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0 || !databaseConfigured()) return new Map();
  const people = await db().person.findMany({ where: { id: { in: unique } }, select: { id: true, email: true, displayName: true, handle: true, slackId: true } });
  return new Map(people.map((person) => [person.id, sampleStaffEnabled() ? handleForEmail(person.email) : teamIdentifier(person)]));
}

function personCreatedAt(grants: readonly { grantedAt: Date }[], fallback: Date): string {
  const first = grants.reduce<Date | null>((earliest, grant) => (!earliest || grant.grantedAt < earliest ? grant.grantedAt : earliest), null);
  return (first ?? fallback).toISOString();
}

function sampleLogAction(before: readonly string[], after: readonly string[]): string {
  if (before.length === 0 && after.length > 0) return "added";
  if (before.length > 0 && after.length === 0) return "removed";
  return "updated";
}

async function refreshDatabaseLog(): Promise<TeamLogRow[]> {
  const events = await db().auditEvent.findMany({
    where: { targetType: "Person", action: { in: ["team.role.change", "team.role.undo"] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });
  const ids = [...new Set(events.flatMap((event) => [event.targetId, event.actorId]))];
  const persons = ids.length
    ? await db().person.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, displayName: true, handle: true, slackId: true } })
    : [];
  const byId = new Map(persons.map((person) => [person.id, person]));
  return events.map((event) => {
    const target = byId.get(event.targetId);
    const actorPerson = byId.get(event.actorId);
    const before = toPixlPermissions(auditPermissionList(event.before));
    const after = toPixlPermissions(auditPermissionList(event.after));
    return {
      id: event.id,
      audit_id: event.id,
      source: "audit",
      slack_id: target ? teamIdentifier(target) : event.targetId,
      person_key: event.targetId,
      name: target?.displayName ?? event.targetId,
      action: event.action === "team.role.undo" ? "undo" : sampleLogAction(before, after),
      before,
      after,
      actor: actorPerson?.displayName ?? event.actorId,
      reason: event.reason,
      created_at: event.createdAt.toISOString(),
    };
  });
}

export async function refreshTeamStoreFromDatabase(): Promise<void> {
  if (sampleStaffEnabled() || !databaseConfigured()) return;
  const owners = ownerEmails();
  const members = await db().person.findMany({
    where: {
      OR: [
        { roles: { some: { role: { in: [...STAFF_ROLES] } } } },
        ...(owners.length ? [{ email: { in: owners } }] : []),
      ],
    },
    include: { roles: { select: { role: true, grantedAt: true } } },
    orderBy: { createdAt: "asc" },
  });
  const log = await refreshDatabaseLog();
  const admins = new Map<string, AdminRow>();
  const helpers = new Map<string, HelperRowSample>();
  const fulfillers = new Map<string, HelperRowSample>();
  for (const person of members) {
    const key = teamIdentifier(person);
    const permissions = toPixlPermissions(person.roles.map((grant) => grant.role));
    const createdAt = personCreatedAt(person.roles, person.createdAt);
    const adminPermissions = permissions.filter((permission) => permission !== "helper" && permission !== "fulfiller");
    if (adminPermissions.length) {
      admins.set(key, { slack_id: key, name: person.displayName, permissions: adminPermissions, added_by: "database", created_at: createdAt });
    }
    if (permissions.includes("helper")) helpers.set(key, { slack_user_id: key, created_at: createdAt });
    if (permissions.includes("fulfiller")) fulfillers.set(key, { slack_user_id: key, created_at: createdAt });
  }
  peopleStore.admins.clear();
  peopleStore.helpers.clear();
  peopleStore.fulfillers.clear();
  for (const [key, row] of admins) peopleStore.admins.set(key, row);
  for (const [key, row] of helpers) peopleStore.helpers.set(key, row);
  for (const [key, row] of fulfillers) peopleStore.fulfillers.set(key, row);
  peopleStore.log.splice(0, peopleStore.log.length, ...log);
  peopleStore.nextLogId = 0;
}
