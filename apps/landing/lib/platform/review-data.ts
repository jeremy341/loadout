// The review desk's read model. Server only (uses the database). Read only: every write is in review-actions.ts.
//
// API:
//   DESK_STATUSES                          the ship states the desk lists (everything past draft and logging)
//   loadDeskShip({ id } | { seq })         one ship with its owner, journals and review facts, or null
//   listDeskShips()                        every ship in a desk state, oldest wait first; journals carry hours only
//   loadDeskJournals(seq)                  one ship's journal entries in full, oldest first
//   listPersonNames(ids)                   id -> display name
//   pendingOreFor(projectId)               sum of pending approved-hours rows for the project
//   listShipAudits({projectId?, actions?, limit?})  the review history from AuditEvent rows (action "review.*", audit.ts REVIEW_AUDIT_PREFIX)
//   assignmentView(ship, now)              { reservedFor, hoursLeft, locked, reminderDue } for the first-pass queue
//   factsForReviewer(ship, viewerId)       the ShipFacts a viewer's decision is made on: a collaborator or invitee under a
//                                          SelfReviewException for this project is taken off the lists for that viewer only
//   minutesOf(hours)                       a journal's hours as whole minutes
//
// Team facts: collaboratorIds are the accepted ProjectCollaborator rows, pendingInviteIds the invited ones (team-actions.ts teamFacts).
// Declined rows count for neither, so self-review is enforced by review-rules.ts canReview and canHold through these lists.
// Owners are never lifted by an exception.
//
// Builder redaction: this payload is reviewer-only. Owner fields are id, displayName and birthday (the age flag); no email and no
// slack id. A builder sees only their own reviewNote and reviewReason through the builder pages and api-v1 (privacy.ts).
import { birthdayOf } from "./birthday";
import { Prisma } from "../generated/prisma/client";
import { db } from "./db";
import { shelvedOf } from "./project-shelf";
import { REVIEW_AUDIT_PREFIX } from "./audit";
import { teamFacts } from "./team-actions";
import { selfReviewExceptionIds, type SelfReviewGrant } from "../reviewer/access";
import { assignmentReminderDue, assignmentWindow } from "./review-rules";
import { kindOfTrack, type DeskKind, type ShipFacts } from "./review-decisions";
import { LAPSE_HOSTS, validateLapseUrl } from "./lapse";
import { PARKED_STATUS } from "./review";

export const DESK_STATUSES = ["submitted", "in-review", PARKED_STATUS, "second-pass", "needs-changes", "approved", "banned"] as const;

// The projects the desk lists: every ship in a desk state, and archived or rejected ones whatever their status.
export const DESK_LISTED_WHERE = { OR: [{ status: { in: [...DESK_STATUSES] } }, { archivedAt: { not: null } }, { rejectedAt: { not: null } }] };

export const minutesOf = (hours: number): number => Math.round(hours * 60);

export type DeskJournal = {
  id: string;
  seq: number;
  title: string;
  body: string;
  hours: number;
  minutes: number;
  status: string;
  reviewAction: string | null;
  keptMinutes: number | null;
  totalCutMinutes?: number;
  reviewReason: string | null;
  authorId: string;
  createdAt: Date;
  editedAt: Date | null;
  lapseUrl: string | null;
  lapseVerified: boolean | null;
  /** Hackatime time added at submit (tracked-time.ts). */
  tracked?: boolean;
};

export type DeskShip = {
  id: string;
  seq: number;
  title: string;
  description: string | null;
  capabilityStatement: string | null;
  openSourceLicense: string | null;
  aiUseCategories: string[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
  fitGateOutcome: string | null;
  fitGateAt: Date | null;
  track: string | null;
  kind: DeskKind;
  status: string;
  repoUrl: string | null;
  demoUrl: string | null;
  isUpdate: boolean;
  changeNote: string | null;
  resubmitCount: number;
  createdAt: Date;
  submittedAt: Date | null;
  firstShippedAt: Date | null;
  reshippedAt: Date | null;
  approvedMinutes: number;
  reviewNote: string | null;
  reviewReason: string | null;
  bannedAt: Date | null;
  firstPassBy: string | null;
  firstPassAt: Date | null;
  firstPassNote: string | null;
  firstPassAiMinutes: number | null;
  firstPassMinutes: number | null;
  triage: string | null;
  triageBy: string | null;
  triageNote: string | null;
  triageAt: Date | null;
  heldAt: Date | null;
  heldBy: string | null;
  holdReason: string | null;
  assignedTo: string | null;
  assignmentRemindedAt: Date | null;
  proposedBanBy: string | null;
  proposedBanReason: string | null;
  flagshipAt: Date | null;
  secondPassChecks: string[];
  deadlineExtendedUntil: Date | null;
  statusChangedAt: Date | null;
  // No email. birthday is read on both loads: the reviewer dash shows the "turned 19 since shipping" flag, and the server
  // verdict action derives that same flag itself so a caller cannot drop the age justification.
  owner: { id: string; displayName: string; birthday: Date | null };
  journals: DeskJournal[];
  claimedMinutes: number;
  archivedAt: Date | null;
  rejectedAt: Date | null;
  rejectReason: string | null;
  rejectBy: string | null;
  revertedAt: Date | null;
  facts: ShipFacts;
  // Person ids that an active, project-scoped SelfReviewException lifts self-review for on this ship. Read with factsForReviewer.
  selfReviewExceptionIds: string[];
};

// The queue and the counts need only whose hours each entry holds. The text of every entry of every ship is read for one ship at a
// time (loadDeskShip, loadDeskJournals), so the list does not grow with what builders have written.
const journalOrder = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.JournalEntryOrderByWithRelationInput[];
const journalSelect = { id: true, seq: true, title: true, body: true, hours: true, status: true, reviewAction: true, keptMinutes: true, totalCutMinutes: true, reviewReason: true, authorId: true, createdAt: true, editedAt: true, lapseUrl: true, tracked: true } satisfies Prisma.JournalEntrySelect;
const listJournalSelect = { authorId: true, hours: true, keptMinutes: true, tracked: true } satisfies Prisma.JournalEntrySelect;

export type DeskListShip = Omit<DeskShip, "journals"> & { journals: { authorId: string; hours: number; minutes: number; keptMinutes: number | null }[] };

const baseSelect = {
  id: true,
  seq: true,
  ownerId: true,
  title: true,
  description: true,
  capabilityStatement: true,
  openSourceLicense: true,
  aiUseCategories: true,
  aiEstimatedPercent: true,
  aiGeneratedDescription: true,
  fitGateOutcome: true,
  fitGateAt: true,
  track: true,
  status: true,
  repoUrl: true,
  demoUrl: true,
  isUpdate: true,
  changeNote: true,
  resubmitCount: true,
  createdAt: true,
  submittedAt: true,
  firstShippedAt: true,
  reshippedAt: true,
  approvedMinutes: true,
  reviewNote: true,
  reviewReason: true,
  bannedAt: true,
  firstPassBy: true,
  firstPassAt: true,
  firstPassNote: true,
  firstPassAiMinutes: true,
  firstPassMinutes: true,
  triage: true,
  triageBy: true,
  triageNote: true,
  triageAt: true,
  heldAt: true,
  heldBy: true,
  holdReason: true,
  assignedTo: true,
  assignmentRemindedAt: true,
  proposedBanBy: true,
  proposedBanReason: true,
  flagshipAt: true,
  secondPassChecks: true,
  deadlineExtendedUntil: true,
  statusChangedAt: true,
  claimedBy: true,
  claimedAt: true,
  claimHeartbeatAt: true,
  archivedAt: true,
  rejectedAt: true,
  rejectReason: true,
  rejectBy: true,
  revertedAt: true,
  collaborators: { select: { personId: true, status: true } },
} satisfies Prisma.ProjectSelect;

// Both loads take the owner's name and birthday: the action needs the birthday to derive the age-justification flag, and the
// reviewer dash needs it for the same flag it shows to final reviewers.
// The owner's ban flag feeds facts.ownerBanned only (a banned builder's ship cannot be approved); the date itself is not passed on.
const ownerSelect = { select: { id: true, displayName: true, birthday: true, sealedBirthday: true, bannedAt: true } } satisfies Prisma.PersonDefaultArgs;
const projectSelect = { ...baseSelect, owner: ownerSelect, journal: { orderBy: journalOrder, select: journalSelect } } satisfies Prisma.ProjectSelect;
const listSelect = { ...baseSelect, owner: ownerSelect, journal: { orderBy: journalOrder, select: listJournalSelect } } satisfies Prisma.ProjectSelect;

type Loaded = NonNullable<Awaited<ReturnType<typeof findOne>>>;
type DeskRow = Omit<Loaded, "owner"> & { owner: { id: string; displayName: string; birthday?: Date | null; sealedBirthday?: string | null; bannedAt?: Date | null } };
type ProjectFields = Omit<DeskRow, "journal">;

function findOne(where: { id: string } | { seq: number }) {
  return db().project.findUnique({ where, select: projectSelect });
}

// Pure mapping from a loaded project row to the reviewer payload. Exported so the tests can check what reaches reviewers.
function reviewerJournal(entry: DeskRow["journal"][number], lapseHosts: readonly string[]): DeskJournal {
  const link = entry.lapseUrl ? validateLapseUrl(entry.lapseUrl, lapseHosts) : null;
  return {
    ...entry,
    minutes: minutesOf(entry.hours),
    lapseUrl: link?.ok ? link.value : null,
    lapseVerified: link?.ok ? link.verified : null,
  };
}

export function toDeskShip(row: DeskRow, exceptionIds: readonly string[] = [], lapseHosts: readonly string[] = LAPSE_HOSTS): DeskShip {
  const { journal, ...fields } = row;
  return shipFields(fields, journal.map((entry) => reviewerJournal(entry, lapseHosts)), exceptionIds);
}

function shipFields<J extends { minutes: number; authorId: string }>(row: ProjectFields, journals: J[], exceptionIds: readonly string[]): Omit<DeskShip, "journals"> & { journals: J[] } {
  const { collaborators, claimedBy, claimedAt, claimHeartbeatAt, ownerId, ...rest } = row;
  const team = teamFacts(collaborators);
  return {
    ...rest,
    owner: { id: row.owner.id, displayName: row.owner.displayName, birthday: birthdayOf(row.owner) },
    kind: kindOfTrack(row.track),
    journals,
    claimedMinutes: journals.reduce((sum, entry) => sum + entry.minutes, 0),
    selfReviewExceptionIds: [...exceptionIds],
    facts: {
      ownerId,
      kind: kindOfTrack(row.track),
      status: row.status,
      heldAt: row.heldAt,
      heldBy: row.heldBy,
      holdReason: row.holdReason,
      claimedBy,
      claimedAt,
      claimHeartbeatAt,
      triage: row.triage,
      assignedTo: row.assignedTo,
      reshippedAt: row.reshippedAt,
      proposedBanBy: row.proposedBanBy,
      firstPassBy: row.firstPassBy,
      // Anyone with a journal entry counts as on the team, even after leaving it: nobody reviews their own hours.
      collaboratorIds: [...new Set([...team.collaboratorIds, ...journals.map((entry) => entry.authorId).filter((id) => id !== ownerId)])],
      pendingInviteIds: team.pendingInviteIds,
      ownerBanned: Boolean(row.owner.bannedAt),
      shelved: shelvedOf(row),
    },
  };
}

// Active, project-scoped grants for the given projects (one query). Expired and person-wide grants are not read.
async function exceptionsByProject(projectIds: readonly string[], now: Date): Promise<SelfReviewGrant[]> {
  if (projectIds.length === 0) return [];
  return db().selfReviewException.findMany({
    where: { projectId: { in: [...projectIds] }, expiresAt: { gt: now } },
    select: { personId: true, projectId: true, expiresAt: true },
  });
}

// The viewer-scoped facts a review decision uses. Without an exception this is the stored facts unchanged. With one, the viewer
// is taken off the collaborator and invitee lists for this ship only, so canReview/canHold/authorizeShip treat them as allowed.
// The owner is never removed, so an exception cannot let anyone review a ship they own.
export function factsForReviewer(ship: Pick<DeskShip, "facts" | "selfReviewExceptionIds">, viewerId: string): ShipFacts {
  if (!ship.selfReviewExceptionIds.includes(viewerId)) return ship.facts;
  return {
    ...ship.facts,
    collaboratorIds: ship.facts.collaboratorIds.filter((id) => id !== viewerId),
    pendingInviteIds: ship.facts.pendingInviteIds.filter((id) => id !== viewerId),
  };
}

export async function loadDeskShip(where: { id: string } | { seq: number }, now: Date = new Date()): Promise<DeskShip | null> {
  const row = await findOne(where);
  if (!row) return null;
  const grants = await exceptionsByProject([row.id], now);
  return toDeskShip(row, selfReviewExceptionIds(grants, row.id, now));
}

export async function loadDeskJournals(seq: number): Promise<DeskJournal[]> {
  const rows = await db().journalEntry.findMany({ where: { project: { seq } }, orderBy: journalOrder, select: journalSelect });
  return rows.map((entry) => reviewerJournal(entry, LAPSE_HOSTS));
}

export async function listDeskShips(now: Date = new Date()): Promise<DeskListShip[]> {
  const rows = await db().project.findMany({
    // Archived and rejected ships stay listed whatever their status, so staff can still open and restore them.
    where: DESK_LISTED_WHERE,
    select: listSelect,
    orderBy: [{ firstShippedAt: "asc" }, { submittedAt: "asc" }, { seq: "asc" }],
  });
  const grants = await exceptionsByProject(
    rows.map((row) => row.id),
    now,
  );
  return rows.map(({ journal, ...row }) => shipFields(row, journal.map((entry) => ({ ...entry, minutes: minutesOf(entry.hours) })), selfReviewExceptionIds(grants, row.id, now)));
}

export async function listPersonNames(ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const people = await db().person.findMany({ where: { id: { in: unique } }, select: { id: true, displayName: true } });
  return new Map(people.map((person) => [person.id, person.displayName]));
}

// The names and sign-in emails of staff and builders, for the desk's identity rule (reviewer-dash/lib/real.ts). The email only
// picks a seeded test account's sample handle; it never leaves the server.
export async function listDeskPeople(ids: readonly string[]): Promise<Map<string, { displayName: string; email: string }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const people = await db().person.findMany({ where: { id: { in: unique } }, select: { id: true, displayName: true, email: true } });
  return new Map(people.map((person) => [person.id, { displayName: person.displayName, email: person.email }]));
}

// Teammates' birthdays, for the age column of a team ship. Like the owner's, only the age is shown.
export async function listDeskBirthdays(ids: readonly string[]): Promise<Map<string, Date | null>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const people = await db().person.findMany({ where: { id: { in: unique } }, select: { id: true, birthday: true, sealedBirthday: true } });
  return new Map(people.map((person) => [person.id, birthdayOf(person)]));
}

export async function pendingOreFor(projectId: string): Promise<number> {
  const sum = await db().ledgerEntry.aggregate({ where: { projectId, status: "pending", kind: { in: ["approved_hours", "adjustment"] } }, _sum: { amountOre: true } });
  return sum._sum.amountOre ?? 0;
}

export type ShipAudit = { id: string; projectId: string; actorId: string; action: string; reason: string; after: Record<string, unknown>; createdAt: Date };

// One page of the verdict history, newest first, and how many rows there are in all. A row's verdict is `after.verdict`, or what
// `actionVerdicts` says for its action; only rows with a verdict in `verdicts` and a project that still exists are counted, so the
// total matches the rows the desk can show. `actorIds` keeps it to those people.
export async function pageShipAuditRows(filter: {
  actions: readonly string[];
  actionVerdicts: Readonly<Record<string, string>>;
  verdicts: readonly string[];
  actorIds?: readonly string[];
  range: (total: number) => { skip: number; take: number };
}): Promise<{ rows: ShipAudit[]; total: number }> {
  const byAction = Prisma.join(Object.entries(filter.actionVerdicts).map(([action, verdict]) => Prisma.sql`WHEN ${action} THEN ${verdict}`), " ");
  const actor = filter.actorIds ? Prisma.sql`AND a."actorId" IN (${Prisma.join([...filter.actorIds])})` : Prisma.empty;
  const from = Prisma.sql`FROM "AuditEvent" a JOIN "Project" p ON p."id" = a."targetId"
    WHERE a."targetType" = 'project' AND a."action" IN (${Prisma.join([...filter.actions])})
    AND (CASE a."action" ${byAction} ELSE a."after"->>'verdict' END) IN (${Prisma.join([...filter.verdicts])}) ${actor}`;
  const [{ total }] = await db().$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${from}`;
  const { skip, take } = filter.range(total);
  if (take <= 0) return { rows: [], total };
  const ids = await db().$queryRaw<{ id: string }[]>`SELECT a."id" ${from} ORDER BY a."createdAt" DESC, a."id" DESC LIMIT ${take} OFFSET ${skip}`;
  const rows = await db().auditEvent.findMany({ where: { id: { in: ids.map((row) => row.id) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  return { rows: rows.map(toShipAudit), total };
}

const toShipAudit = (row: Prisma.AuditEventGetPayload<object>): ShipAudit => ({ id: row.id, projectId: row.targetId, actorId: row.actorId, action: row.action, reason: row.reason, after: (row.after as Record<string, unknown> | null) ?? {}, createdAt: row.createdAt });

// The history rows. `actions` narrows to the rows that are wanted (verdicts, notes): claims and five-minute heartbeats are
// "review." rows too and would otherwise crowd the real history out of any limit. No limit unless one is asked for.
export async function listShipAudits(filter: { projectId?: string; actions?: readonly string[]; limit?: number } = {}): Promise<ShipAudit[]> {
  const rows = await db().auditEvent.findMany({
    where: {
      targetType: "project",
      action: filter.actions ? { in: [...filter.actions] } : { startsWith: REVIEW_AUDIT_PREFIX },
      ...(filter.projectId ? { targetId: filter.projectId } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(filter.limit ? { take: filter.limit } : {}),
  });
  return rows.map(toShipAudit);
}

// Who and what an audit row is about, for any project: an unshipped one is a draft again and no longer on the desk.
export type AuditProject = { id: string; seq: number; title: string; status: string; ownerId: string };
export async function listAuditProjects(ids: readonly string[]): Promise<Map<string, AuditProject>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db().project.findMany({ where: { id: { in: unique } }, select: { id: true, seq: true, title: true, status: true, ownerId: true } });
  return new Map(rows.map((row) => [row.id, row]));
}

// First-pass queue flags, computed on read (no cron yet): who the ship is reserved for, how long is left, and whether the 24 hour
// reminder is due. The reminder is delivered later, with notifications.
export function assignmentView(ship: Pick<DeskShip, "assignedTo" | "reshippedAt" | "assignmentRemindedAt">, now: Date) {
  if (!ship.assignedTo) return { reservedFor: null as string | null, hoursLeft: 0, locked: false, reminderDue: false };
  const window = assignmentWindow({ reshippedAt: ship.reshippedAt, now });
  const open = !window.backToQueue;
  return {
    reservedFor: open ? ship.assignedTo : null,
    hoursLeft: open ? window.hoursLeft : 0,
    locked: open,
    reminderDue: assignmentReminderDue({ reshippedAt: ship.reshippedAt, reminderSentAt: ship.assignmentRemindedAt, now }),
  };
}
