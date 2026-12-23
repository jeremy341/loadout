// Staff impersonation: a staff member opens the participant dashboard as one builder, to see what that builder sees.
//
// Ported from Stasis (references/stasis @ 7a230ced9ad793f0ad4cda30a7d71c02a58da6b6):
//   app/api/admin/impersonate/route.ts   POST: admin only, "cannot impersonate yourself", a NEW credential is created for the target,
//                                        1 hour long, and the action is audited (ADMIN_IMPERSONATE). DELETE: end it.
//   app/components/ImpersonationBanner.tsx  the banner with an "End Impersonation" button on every dashboard page.
// What is kept 1:1: admin-only start, the self guard, a fresh one-hour credential for the target (never a participant Session),
// an audit row at the start, a banner that always says who is being acted as, and an explicit end.
// What differs, on purpose:
//   - Stasis swaps the browser's session cookie for the target's and stashes the admin's own token in a second cookie so it can
//     swap back. Here the staff session is never touched: the impersonation lives in its own httpOnly cookie
//     (IMPERSONATION_COOKIE in session.ts) that readViewer() validates on the participant site only. Its token hash exists only
//     on the Impersonation row, so the ordinary Session reader cannot accept it.
//   - Stasis keeps no record beyond the audit log. Here an Impersonation row (actor, subject, tokenHash, reason, startedAt,
//     endedAt) says who looked at whom and for how long; the audit rows carry the same facts with the written reason.
//   - Stasis has no reason prompt and no "other admins" guard (its route only refuses yourself). LOADOUT asks for a written reason
//     (lib/platform/audit.ts checkReason, as every staff write does) and also refuses owners and admins as the subject, so
//     impersonation can never be used to step sideways into a stronger account.
//   - Stasis's banner reads a non-httpOnly cookie in the browser. Here it is a server component that asks the database, so a
//     forged or stale cookie cannot make it show or hide anything, and the subject's browser never receives a thing.
//
// Who may start one (the owner's access matrix): the "reviewer" requirement, plus an extra gate: an owner, or a person holding an
// "admin" role grant. "admin" is not a role the review site reads (lib/reviewer/access.ts STAFF_ROLES does not list it, and
// access-levels.test.ts pins that an "admin" grant alone opens nothing); it is only the marker this gate looks for, written by
// the superadmin bootstrap page. So an admin grant on its own adds no access, and owners stay env-only.
//
// This file has no Next imports beyond what session.ts already pulls in, so the lifecycle is testable against the local database.
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";
import { hashToken, newToken, ownerEmails } from "./session";
import { resolvePersonAccess, satisfies } from "@/lib/reviewer/access";

// The role-grant value the superadmin bootstrap writes and the impersonation gate reads (Stasis's Role.ADMIN).
export const ADMIN_ROLE = "admin";

// One hour, as Stasis (maxAge 60 * 60 on the cookie). Impersonating is a short look, not a login.
export const IMPERSONATION_MINUTES = 60;

export function impersonationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOADOUT_IMPERSONATION_ENABLED === "1";
}

export function impersonationExpiry(now: Date): Date {
  return new Date(now.getTime() + IMPERSONATION_MINUTES * 60 * 1000);
}

export type StaffPerson = { id: string; email: string; roles: readonly string[] };
export type SubjectPerson = StaffPerson & { bannedAt: Date | null; erasureRequested?: boolean };

// The gate for starting: the "reviewer" requirement (owners pass every requirement, a reviewer needs the grant and no no_review
// marker) and then owner-or-admin. Role grants come in raw, so the "admin" marker is visible even though access.ts ignores it.
export function mayImpersonate(person: StaffPerson, owners: readonly string[]): boolean {
  const access = resolvePersonAccess(person, owners);
  if (!access || !satisfies(access, "reviewer")) return false;
  return access.isOwner || person.roles.includes(ADMIN_ROLE);
}

// One message for every subject refusal. The specific reason belongs in the audit row only: the error a staff member sees must not
// reveal which guard stopped them (for example, that an account is an owner or is banned).
export const SUBJECT_REFUSAL_MESSAGE = "That builder can't be acted as.";

export type SubjectRefusal = {
  code: "self" | "owner" | "admin" | "banned" | "erased";
  // The specific, internal reason. Written to the audit event, never shown to the caller.
  reason: string;
  // The single generic message returned to the caller.
  message: string;
};

const refuse = (code: SubjectRefusal["code"], reason: string): SubjectRefusal => ({ code, reason, message: SUBJECT_REFUSAL_MESSAGE });

// Why this person cannot be the subject, or null. Stasis refuses yourself; the owner, admin and banned checks are LOADOUT's.
export function subjectRefusal(actor: StaffPerson, subject: SubjectPerson, owners: readonly string[]): SubjectRefusal | null {
  if (subject.id === actor.id) return refuse("self", "Refused: the staff member tried to impersonate themselves.");
  if (owners.includes(subject.email.trim().toLowerCase())) return refuse("owner", "Refused: the subject is an owner.");
  if (subject.roles.includes(ADMIN_ROLE)) return refuse("admin", "Refused: the subject is an admin.");
  if (subject.bannedAt) return refuse("banned", "Refused: the subject is banned.");
  if (subject.erasureRequested) return refuse("erased", "Refused: the subject has an active or completed erasure request.");
  return null;
}

export type StartResult =
  | { ok: true; token: string; expiresAt: Date; impersonationId: string }
  | { ok: false; message: string };

type Tx = Parameters<Parameters<ReturnType<typeof db>["$transaction"]>[0]>[0];

// Closes one open impersonation, cleans up a legacy shared Session hash if present, and writes the audit row in one transaction.
async function closeRow(
  tx: Tx,
  row: { id: string; actorId: string; subjectId: string; tokenHash: string; startedAt: Date },
  reason: string,
  now: Date,
): Promise<void> {
  await tx.impersonation.update({ where: { id: row.id }, data: { endedAt: now } });
  await tx.session.deleteMany({ where: { tokenHash: row.tokenHash } });
  await recordAudit(tx, {
    actorId: row.actorId,
    action: "impersonation.end",
    targetType: "Person",
    targetId: row.subjectId,
    reason,
    before: { impersonationId: row.id, subjectId: row.subjectId, startedAt: row.startedAt.toISOString(), endedAt: null },
    after: { impersonationId: row.id, subjectId: row.subjectId, endedAt: now.toISOString() },
  });
}

// Opens an impersonation. The raw token is returned once for the cookie; only its hash is stored on the Impersonation row, where
// the unique index on tokenHash guarantees one row per token. A staff member has at most one
// open impersonation: starting another closes the first, so the banner never has two answers.
export async function startImpersonation(input: {
  actorId: string;
  subjectId: string;
  reason: unknown;
  now?: Date;
}): Promise<StartResult> {
  if (!impersonationEnabled()) return { ok: false, message: "Impersonation is turned off." };
  const reason = checkReason(input.reason);
  if (!reason.ok) return { ok: false, message: reason.message };
  const now = input.now ?? new Date();
  const owners = ownerEmails();
  const token = newToken();
  const tokenHash = hashToken(token);
  const expiresAt = impersonationExpiry(now);

  const outcome = await db().$transaction(async (tx) => {
    // Serialize starts for one staff member and coordinate with erasure's Person-row lock. A stable order avoids deadlocks when
    // the same two accounts appear in overlapping start requests.
    for (const personId of [...new Set([input.actorId, input.subjectId])].sort()) {
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
    }
    const [actor, subject] = await Promise.all([
      tx.person.findUnique({ where: { id: input.actorId }, include: { roles: true } }),
      tx.person.findUnique({ where: { id: input.subjectId }, include: { roles: true } }),
    ]);
    if (!actor || actor.bannedAt) return { ok: false as const, message: "You can't do that." };
    const actorPerson: StaffPerson = { id: actor.id, email: actor.email, roles: actor.roles.map((grant) => grant.role) };
    if (!mayImpersonate(actorPerson, owners)) return { ok: false as const, message: "Impersonating needs an owner or admin." };
    if (!subject) return { ok: false as const, message: "That builder has no account to act as." };

    const erasure = await tx.erasureRequest.findFirst({
      where: { personId: subject.id, status: { in: ["requested", "done"] } },
      select: { id: true },
    });
    const refusal = subjectRefusal(
      actorPerson,
      {
        id: subject.id,
        email: subject.email,
        roles: subject.roles.map((grant) => grant.role),
        bannedAt: subject.bannedAt,
        erasureRequested: !!erasure,
      },
      owners,
    );
    if (refusal) {
      // The audit row carries the specific reason; the caller sees only the generic refusal.
      await recordAudit(tx, {
        actorId: actor.id,
        action: "impersonation.refused",
        targetType: "Person",
        targetId: subject.id,
        reason: refusal.reason,
        before: { code: refusal.code },
      });
      return { ok: false as const, message: refusal.message };
    }

    const open = await tx.impersonation.findMany({ where: { actorId: actor.id, endedAt: null } });
    for (const row of open) await closeRow(tx, row, "Replaced by a new impersonation.", now);
    const row = await tx.impersonation.create({
      data: { actorId: actor.id, subjectId: subject.id, tokenHash, reason: reason.reason, startedAt: now },
    });
    await recordAudit(tx, {
      actorId: actor.id,
      action: "impersonation.start",
      targetType: "Person",
      targetId: subject.id,
      reason: reason.reason,
      after: { impersonationId: row.id, subjectId: subject.id, expiresAt: expiresAt.toISOString() },
    });
    return { ok: true as const, impersonationId: row.id };
  });
  if (!outcome.ok) return outcome;
  return { ok: true, token, expiresAt, impersonationId: outcome.impersonationId };
}

// Ends the impersonation the cookie token belongs to. Anyone holding the token may end it (it is httpOnly, held only by the
// staff member), and an already-ended or unknown token is a quiet false, so ending twice is safe. An expired but unclosed row is
// closed here too, which is the only place a lapsed impersonation gets its endedAt.
export async function endImpersonation(token: string, now = new Date()): Promise<boolean> {
  const tokenHash = hashToken(token);
  return db().$transaction(async (tx) => {
    const row = await tx.impersonation.findUnique({ where: { tokenHash } });
    if (!row || row.endedAt) return false;
    await closeRow(tx, row, "Impersonation ended.", now);
    return true;
  });
}

export type ActiveImpersonation = {
  id: string;
  expiresAt: Date;
  actor: { id: string; displayName: string };
  // The subject as readViewer's toViewer expects it.
  subject: {
    id: string;
    email: string;
    displayName: string;
    bannedAt: Date | null;
    roles: { role: string }[];
  };
};

// The open impersonation for a cookie token, or null. Re-checked on every read, so it stops working when the row ends or expires,
// the staff member loses the gate or is banned, or the subject becomes privileged, banned, or subject to erasure.
export async function readImpersonation(token: string, now = new Date()): Promise<ActiveImpersonation | null> {
  if (!impersonationEnabled()) return null;
  const tokenHash = hashToken(token);
  const row = await db().impersonation.findUnique({
    where: { tokenHash },
    include: { actor: { include: { roles: true } }, subject: { include: { roles: true } } },
  });
  if (!row || row.endedAt) return null;
  const expiresAt = impersonationExpiry(row.startedAt);
  if (expiresAt <= now) return null;
  if (row.actor.bannedAt) return null;

  const erasure = await db().erasureRequest.findFirst({
    where: { personId: row.subjectId, status: { in: ["requested", "done"] } },
    select: { id: true },
  });

  const owners = ownerEmails();
  const actor: StaffPerson = { id: row.actor.id, email: row.actor.email, roles: row.actor.roles.map((grant) => grant.role) };
  if (!mayImpersonate(actor, owners)) return null;
  const subject: SubjectPerson = {
    id: row.subject.id,
    email: row.subject.email,
    roles: row.subject.roles.map((grant) => grant.role),
    bannedAt: row.subject.bannedAt,
    erasureRequested: !!erasure,
  };
  if (subjectRefusal(actor, subject, owners)) return null;
  return {
    id: row.id,
    expiresAt,
    actor: { id: row.actor.id, displayName: row.actor.displayName },
    subject: row.subject,
  };
}
