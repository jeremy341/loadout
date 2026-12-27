// Reads and writes behind the public journal link. Server only. A read takes no session: the token in the address is the whole
// permission, so every way of failing returns null and the caller answers one plain 404. What leaves here is the project title,
// its journal entries and their photos, and for a team the authors' public handles. Never a name, email, Slack id or address.
// The writes check nothing about the person: the desk actions (reviewer-dash/app/actions-review.ts) do that first.
import { LIVE_PROJECT } from "./project-shelf";
import { clientIp, UNKNOWN_IP } from "./client-ip";
import { databaseConfigured, db } from "./db";
import { isShareAddress, newShareToken, tokenMatches } from "./journal-share";
import { checkLimit } from "./rate-limit-db";

const MINUTE_MS = 60_000;
// Per address and per minute. Without a trusted proxy every visitor shares the "unknown" bucket, so it gets more room.
const LIMITS = { page: { known: 30, unknown: 600 }, photo: { known: 300, unknown: 2400 } } as const;

export async function shareReadAllowed(kind: keyof typeof LIMITS, headers: Headers, now?: number): Promise<boolean> {
  if (!databaseConfigured()) return false;
  const ip = clientIp({ headers });
  const limit = LIMITS[kind][ip === UNKNOWN_IP ? "unknown" : "known"];
  return (await checkLimit({ key: `journal-share:${kind}:${ip}`, limit, windowMs: MINUTE_MS, now })).ok;
}

// The project this address opens, or null. A banned project or a banned owner closes the link; a deleted or erased project has no row.
async function sharedProject(projectId: string, token: string): Promise<{ id: string; title: string } | null> {
  if (!databaseConfigured() || !isShareAddress(projectId, token)) return null;
  const project = await db().project.findFirst({
    where: { id: projectId, status: { not: "banned" }, bannedAt: null, ...LIVE_PROJECT, owner: { bannedAt: null } },
    select: { id: true, title: true, journalShareToken: true },
  });
  if (!tokenMatches(project?.journalShareToken, token) || !project) return null;
  return { id: project.id, title: project.title };
}

export type SharedEntry = {
  id: string;
  title: string;
  body: string;
  hours: number;
  // What a reviewer credited, in hours; null until the entry is reviewed.
  creditedHours: number | null;
  createdAt: Date;
  // When the builder last edited it; null if never.
  editedAt: Date | null;
  // The author's handle, only when more than one person wrote on this project.
  contributor: string | null;
  photos: { id: string; alt: string; width: number; height: number }[];
};

export type SharedJournal = { title: string; entries: SharedEntry[] };

export async function readSharedJournal(projectId: string, token: string): Promise<SharedJournal | null> {
  const project = await sharedProject(projectId, token);
  if (!project) return null;
  const rows = await db().journalEntry.findMany({
    where: { projectId: project.id, author: { bannedAt: null }, tracked: false },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      body: true,
      hours: true,
      keptMinutes: true,
      createdAt: true,
      editedAt: true,
      authorId: true,
      author: { select: { handle: true } },
      media: {
        where: { kind: "photo", deletedAt: null, projectId: project.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, alt: true, width: true, height: true },
      },
    },
  });
  const team = new Set(rows.map((row) => row.authorId)).size > 1;
  return {
    title: project.title,
    entries: rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      hours: row.hours,
      creditedHours: row.keptMinutes === null ? null : row.keptMinutes / 60,
      createdAt: row.createdAt,
      editedAt: row.editedAt,
      contributor: team ? (row.author.handle ?? "a builder") : null,
      photos: row.media,
    })),
  };
}

// The stored file of one photo this link shows: on a saved entry of this project, by an author who is not banned. A cover, a photo
// not yet saved with an entry, a deleted one or another project's photo is null.
export async function sharedPhotoFile(projectId: string, token: string, mediaId: string): Promise<string | null> {
  const project = await sharedProject(projectId, token);
  if (!project) return null;
  const row = await db().journalMedia.findFirst({
    where: { id: mediaId, projectId: project.id, kind: "photo", deletedAt: null, entry: { projectId: project.id, author: { bannedAt: null } } },
    select: { path: true },
  });
  return row?.path ?? null;
}

export async function shareToken(projectId: string): Promise<string | null> {
  const row = await db().project.findUnique({ where: { id: projectId }, select: { journalShareToken: true } });
  return row?.journalShareToken ?? null;
}

export type ShareChange = "create" | "regenerate" | "revoke";

// A link is made only for an approved project with at least one journal entry.
const CAN_CREATE = { status: "approved", journal: { some: { tracked: false } }, ...LIVE_PROJECT } as const;

// What the desk needs to draw the link: the token, and whether one could be made now.
export async function shareState(seq: number): Promise<{ projectId: string; token: string | null; canCreate: boolean } | null> {
  const row = await db().project.findUnique({ where: { seq }, select: { id: true, journalShareToken: true } });
  if (!row) return null;
  const eligible = await db().project.count({ where: { id: row.id, ...CAN_CREATE } });
  return { projectId: row.id, token: row.journalShareToken, canCreate: row.journalShareToken === null && eligible > 0 };
}

// Pixl's ensureJournalShareToken: the link is made when a project gets its final approval, and an existing one is kept. It runs
// after the verdict has committed and never fails it: an owner can make the link later.
export async function ensureShareLink(projectId: string, actorId: string): Promise<void> {
  try {
    await changeShareLink(projectId, "create", actorId);
  } catch {
    console.warn("journal-share.create.failed");
  }
}

// create keeps a link that already exists; regenerate replaces it, so the old address stops working; revoke removes it.
// Returns false when there was nothing to change. Each change is one audit row, without the token.
export async function changeShareLink(projectId: string, change: ShareChange, actorId: string): Promise<boolean> {
  return db().$transaction(async (tx) => {
    const where =
      change === "create"
        ? { id: projectId, journalShareToken: null, ...CAN_CREATE }
        : { id: projectId, journalShareToken: { not: null } };
    const result = await tx.project.updateMany({ where, data: { journalShareToken: change === "revoke" ? null : newShareToken() } });
    if (result.count === 0) return false;
    await tx.auditEvent.create({ data: { actorId, action: `journal-share.${change}`, targetType: "project", targetId: projectId, reason: "" } });
    return true;
  });
}
