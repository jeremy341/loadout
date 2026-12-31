// Collaborator reads and writes. Server only (uses the database). Pure rules are in collaborators.ts.
// Hours stay per person: nothing here moves hours or ledger rows between builders. Removing a collaborator is audited (AuditEvent,
// action "collaborator.remove"). Invites notify the invited builder ("collab-invite"); accepting notifies the owner ("collab-accepted").
//
// API:
//   inviteCollaborator(ownerId, projectId, handle)    -> WriteResult   owner only; max MAX_COLLABORATORS; re-invites a declined builder
//   respondToInvite(personId, projectId, rawDecision) -> WriteResult   "accept" | "decline"
//   removeCollaborator(actorId, projectId, handle)    -> WriteResult   owner removes anyone; a collaborator may remove themself
//   listCollaborators(projectId, viewerId)            -> { handle, status }[]   accepted only, plus pending invites for the owner
//   listInvitesFor(personId)                          -> InviteRow[]   pending invites for this builder, hiding banned owners and blocks
//   listCollaborationsFor(personId)                   -> InviteRow[]   projects this builder has joined
//   collaborationFor(personId, projectId)             -> { status, title, ownerHandle } | null   the builder's own place on a project;
//                                                        a pending invite is hidden on the same terms as in listInvitesFor
//   WriteResult = { ok: true } | { ok: false, message }
import { isLocked } from "./ship";
import { LIVE_PROJECT, NOT_ARCHIVED } from "./project-shelf";
import { cleanHandle } from "./clean-handle";
import { recordAudit } from "./audit";
import { lockPairAndCheckBlock, notBlockedWith } from "./blocks-data";
import { db } from "./db";
import { acceptTitle, canInvite, canRemove, canRespond, inviteTitle, LIMIT_STATUSES } from "./collaborators";
import { clipText } from "./notifications";
import { tell } from "./notices";
import { createRateLimiter } from "./rate-limit";

// Part of a notice's key, so inviting someone again on another day sends a new message.
const today = (): string => new Date().toISOString().slice(0, 10);

export type WriteResult = { ok: true } | { ok: false; message: string };
export type InviteRow = { projectId: string; projectTitle: string; ownerHandle: string | null };

const writeLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const SLOW_DOWN = "Slow down a little and try again.";
const NOT_FOUND_MESSAGE = "That project was not found.";
const NOT_BUILDER_MESSAGE = "That builder was not found.";
const NOT_FOUND: WriteResult = { ok: false, message: NOT_FOUND_MESSAGE };
const NOT_BUILDER: WriteResult = { ok: false, message: NOT_BUILDER_MESSAGE };

export async function inviteCollaborator(ownerId: string, projectId: unknown, rawHandle: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`invite:${ownerId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof projectId !== "string" || projectId === "") return NOT_FOUND;
  const handle = cleanHandle(rawHandle);
  if (handle === "") return NOT_BUILDER;

  const projectExists = await db().project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!projectExists) return NOT_FOUND;
  const target = await db().person.findUnique({ where: { handle }, select: { id: true, bannedAt: true } });
  if (!target) return NOT_BUILDER;

  const result = await db().$transaction(async (tx) => {
    // Read under the pair's lock, so a block cannot commit between this check and the invite.
    const blocked = await lockPairAndCheckBlock(tx, ownerId, target.id);
    // A person ban can commit after the initial lookup, so lock and reread the target before creating the invite.
    const targets = await tx.$queryRaw<{ bannedAt: Date | null; handle: string | null }[]>`
      SELECT "bannedAt", "handle" FROM "Person" WHERE "id" = ${target.id} FOR SHARE`;
    const currentTarget = targets[0];
    if (!currentTarget) return { ok: false as const, message: NOT_BUILDER_MESSAGE };
    const erased = currentTarget.handle === null || Boolean(await tx.erasureRequest.findFirst({
      where: { personId: target.id, status: "done" },
      select: { id: true },
    }));
    // Lock and read the project together, then keep the capacity check and insert under that lock.
    const projects = await tx.$queryRaw<{ ownerId: string; status: string; title: string; ownerHandle: string | null }[]>`
      SELECT p."ownerId", p."status", p."title", owner."handle" AS "ownerHandle"
      FROM "Project" p
      JOIN "Person" owner ON owner."id" = p."ownerId"
      WHERE p."id" = ${projectId} AND p."archivedAt" IS NULL
      FOR UPDATE OF p`;
    const project = projects[0];
    if (!project) return { ok: false as const, message: NOT_FOUND_MESSAGE };

    const existing = await tx.projectCollaborator.findUnique({
      where: { projectId_personId: { projectId, personId: target.id } },
      select: { status: true },
    });
    const activeCount = await tx.projectCollaborator.count({
      where: { projectId, status: { in: [...LIMIT_STATUSES] } },
    });
    const verdict = canInvite({
      actorId: ownerId,
      project,
      target: { id: target.id, banned: currentTarget.bannedAt !== null || erased },
      blocked,
      existingStatus: existing?.status ?? null,
      activeCount,
    });
    if (!verdict.ok) return { ok: false as const, message: verdict.message };

    await tx.projectCollaborator.upsert({
      where: { projectId_personId: { projectId, personId: target.id } },
      create: { projectId, personId: target.id, status: "invited", invitedById: ownerId },
      update: { status: "invited", invitedById: ownerId },
    });
    return { ok: true as const, targetId: target.id, projectTitle: project.title, ownerHandle: project.ownerHandle };
  });
  if (!result.ok) return result;
  await tell(result.targetId, "collab-invite", {
    title: inviteTitle(result.ownerHandle, result.projectTitle),
    href: `/dashboard/projects/${projectId}`,
  }, `invite:${projectId}:${today()}`);
  return { ok: true };
}

export async function respondToInvite(personId: string, projectId: unknown, rawDecision: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`respond:${personId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof projectId !== "string" || projectId === "") return NOT_FOUND;
  if (rawDecision !== "accept" && rawDecision !== "decline") return { ok: false, message: "Choose accept or decline." };
  const row = await db().projectCollaborator.findUnique({
    where: { projectId_personId: { projectId, personId } },
    select: { personId: true, status: true, project: { select: { title: true, ownerId: true } } },
  });
  if (!row) return { ok: false, message: "That invite is not waiting for you." };
  const verdict = canRespond({ personId, row });
  if (!verdict.ok) return verdict;
  const status = rawDecision === "accept" ? "accepted" : "declined";
  const moved = await db().$transaction(async (tx) => {
    // Only an invite that is still listed can be accepted (openInvite): a page loaded before the project was closed or the
    // owner banned still has the button. A shared lock on the project, read under it: a ban, archive or reject writes this row,
    // so it either committed first and is seen here, or waits for this accept. Declining stays open, so an invite can always be
    // turned down.
    if (status === "accepted") {
      await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR SHARE`;
      if ((await tx.projectCollaborator.count({ where: { projectId, personId, ...openInvite(personId) } })) === 0) return 0;
    }
    // The status guard keeps a double click from notifying the owner twice.
    const written = await tx.projectCollaborator.updateMany({
      where: { projectId, personId, status: "invited" },
      data: { status },
    });
    return written.count;
  });
  if (moved === 0) return { ok: false, message: "That invite is not waiting for you." };

  if (status === "accepted") {
    const me = await db().person.findUnique({ where: { id: personId }, select: { handle: true } });
    await tell(row.project.ownerId, "collab-accepted", {
      title: acceptTitle(me?.handle ?? null, row.project.title),
      href: `/dashboard/projects/${projectId}`,
    }, `accepted:${projectId}:${personId}:${today()}`);
  }
  return { ok: true };
}

export async function removeCollaborator(actorId: string, projectId: unknown, rawHandle: unknown): Promise<WriteResult> {
  if (!writeLimiter.check(`remove:${actorId}`).ok) return { ok: false, message: SLOW_DOWN };
  if (typeof projectId !== "string" || projectId === "") return NOT_FOUND;
  const handle = cleanHandle(rawHandle);
  const target = handle === "" ? null : await db().person.findUnique({ where: { handle }, select: { id: true } });
  if (!target) return NOT_BUILDER;
  const row = await db().projectCollaborator.findUnique({
    where: { projectId_personId: { projectId, personId: target.id } },
    select: { personId: true, status: true, project: { select: { ownerId: true, status: true, approvedMinutes: true } } },
  });
  if (!row) return NOT_BUILDER;
  const verdict = canRemove({ actorId, ownerId: row.project.ownerId, row });
  if (!verdict.ok) return verdict;

  await db().$transaction(async (tx) => {
    await tx.projectCollaborator.deleteMany({ where: { projectId, personId: target.id } });
    if (!isLocked(row.project.status) && row.project.approvedMinutes === 0) {
      await tx.hackatimeProject.updateMany({ where: { projectId, personId: target.id }, data: { projectId: null } });
    }
    await recordAudit(tx, {
      actorId,
      action: "collaborator.remove",
      targetType: "Project",
      targetId: projectId,
      reason: actorId === row.project.ownerId ? "Owner removed a collaborator from the project." : "Collaborator left the project.",
      before: { personId: target.id, status: row.status },
    });
  });
  return { ok: true };
}

export async function listCollaborators(projectId: string, viewerId: string): Promise<{ handle: string; status: string }[]> {
  const project = await db().project.findUnique({ where: { id: projectId, ...NOT_ARCHIVED }, select: { ownerId: true } });
  if (!project) return [];
  const isOwner = project.ownerId === viewerId;
  const rows = await db().projectCollaborator.findMany({
    where: {
      projectId,
      status: isOwner ? { in: ["invited", "accepted"] } : "accepted",
      person: { bannedAt: null, handle: { not: null }, ...notBlockedWith(viewerId) },
    },
    orderBy: { person: { handle: "asc" } },
    take: 4,
    select: { status: true, person: { select: { handle: true } } },
  });
  return rows.flatMap((row) => (row.person.handle ? [{ handle: row.person.handle, status: row.status }] : []));
}

// An invite from a banned owner, on a banned, archived or rejected project or across a block is not shown.
const openInvite = (personId: string) =>
  ({ status: "invited", project: { status: { not: "banned" }, ...LIVE_PROJECT, owner: { bannedAt: null, ...notBlockedWith(personId) } } }) as const;
const PLACE_SELECT = { projectId: true, status: true, project: { select: { title: true, owner: { select: { handle: true } } } } } as const;

export async function listInvitesFor(personId: string): Promise<InviteRow[]> {
  const rows = await db().projectCollaborator.findMany({
    where: { personId, ...openInvite(personId) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: PLACE_SELECT,
  });
  return rows.map(toInviteRow);
}

// A project already joined is listed, so it can be left, unless it is archived or rejected (project-shelf.ts).
export async function listCollaborationsFor(personId: string): Promise<InviteRow[]> {
  const rows = await db().projectCollaborator.findMany({
    where: { personId, status: "accepted", project: LIVE_PROJECT },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: PLACE_SELECT,
  });
  return rows.map(toInviteRow);
}

export async function collaborationFor(personId: string, projectId: string): Promise<{ status: string; title: string; ownerHandle: string | null } | null> {
  const row = await db().projectCollaborator.findFirst({
    where: { personId, projectId, project: LIVE_PROJECT, OR: [{ status: { not: "invited" } }, openInvite(personId)] },
    select: PLACE_SELECT,
  });
  return row ? { status: row.status, title: row.project.title, ownerHandle: row.project.owner.handle } : null;
}

function toInviteRow(row: { projectId: string; project: { title: string; owner: { handle: string | null } } }): InviteRow {
  return { projectId: row.projectId, projectTitle: clipText(row.project.title, 120), ownerHandle: row.project.owner.handle };
}
