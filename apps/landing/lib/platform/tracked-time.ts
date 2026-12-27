// Hackatime time counts toward a ship's claim, with journal entries on top, as in Pixl (its computeClaimedHours). At submit each
// person on the ship gets one "tracked" line holding the time not already paid. It is a JournalEntry row so that crediting, the
// team split, per-person cuts and corrections read it with the code they already have.
//
// Software: tracked time is added to the journals, which are for work Hackatime can't see. Hardware: journals describe the build,
// so only tracked time beyond them is added (Pixl does the same).
import type { Prisma } from "../generated/prisma/client";

export const TRACKED_TITLE = "Hackatime";

/** The first day whose time counts (LOADOUT_HACKATIME_START, YYYY-MM-DD). Unset or unreadable: all of it. */
export function trackedStart(env: Record<string, string | undefined> = process.env): Date | null {
  const raw = env.LOADOUT_HACKATIME_START?.trim();
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const at = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** Whole minutes each person can newly claim: all their tracked time less what earlier approvals already counted. */
export function newTrackedMinutes(input: {
  hardware: boolean;
  seconds: ReadonlyMap<string, number>;
  paidMinutes: ReadonlyMap<string, number>;
  journalMinutes: ReadonlyMap<string, number>;
}): Map<string, number> {
  const out = new Map<string, number>();
  for (const [personId, seconds] of input.seconds) {
    const counted = Math.floor(seconds / 60) - (input.hardware ? (input.journalMinutes.get(personId) ?? 0) : 0);
    const fresh = counted - (input.paidMinutes.get(personId) ?? 0);
    if (fresh > 0) out.set(personId, fresh);
  }
  return out;
}

const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);

/** What a submit would add now, read from the same Hackatime days the freeze copies. */
export async function trackedForSubmit(tx: Prisma.TransactionClient, input: { projectId: string; personIds: readonly string[]; hardware: boolean; at: Date }): Promise<Map<string, number>> {
  const mapped = await tx.hackatimeProject.findMany({ where: { projectId: input.projectId, personId: { in: [...input.personIds] } }, select: { personId: true, name: true } });
  if (mapped.length === 0) return new Map();
  const start = trackedStart();
  const days = await tx.hoursDay.findMany({
    where: { source: "hackatime", day: { lte: input.at, ...(start ? { gte: start } : {}) }, OR: mapped.map((row) => ({ personId: row.personId, hackatimeName: row.name })) },
    select: { personId: true, seconds: true },
  });
  const seconds = new Map<string, number>();
  for (const day of days) add(seconds, day.personId, day.seconds);
  const entries = await tx.journalEntry.findMany({ where: { projectId: input.projectId }, select: { authorId: true, hours: true, tracked: true, status: true } });
  const paidMinutes = new Map<string, number>();
  const journalMinutes = new Map<string, number>();
  for (const entry of entries) {
    const minutes = Math.round(entry.hours * 60);
    if (entry.tracked) {
      if (entry.status === "approved") add(paidMinutes, entry.authorId, minutes);
    } else add(journalMinutes, entry.authorId, minutes);
  }
  return newTrackedMinutes({ hardware: input.hardware, seconds, paidMinutes, journalMinutes });
}

/** Replaces the lines no verdict has approved with this submit's. */
export async function writeTrackedEntries(tx: Prisma.TransactionClient, projectId: string, minutes: ReadonlyMap<string, number>): Promise<void> {
  await tx.journalEntry.deleteMany({ where: { projectId, tracked: true, status: { not: "approved" } } });
  if (minutes.size > 0) {
    await tx.journalEntry.createMany({ data: [...minutes].map(([authorId, value]) => ({ projectId, authorId, title: TRACKED_TITLE, body: "", hours: value / 60, tracked: true })) });
  }
}

/** The lines a submit would add, for everyone on the ship who isn't banned. */
export async function pendingTracked(tx: Prisma.TransactionClient, project: { id: string; ownerId: string; track: string | null }, at: Date): Promise<Map<string, number>> {
  const team = await tx.projectCollaborator.findMany({ where: { projectId: project.id, status: "accepted", person: { bannedAt: null } }, select: { personId: true } });
  return trackedForSubmit(tx, { projectId: project.id, personIds: [project.ownerId, ...team.map((row) => row.personId)], hardware: project.track === "Hardware", at });
}

/** Those lines as the ship gate reads them: hours with nothing written. */
export const trackedShipJournals = (minutes: ReadonlyMap<string, number>) =>
  [...minutes.values()].map((value) => ({ hours: value / 60, body: "", lapseUrl: null, photos: 0, photoRule: false, approved: false, tracked: true }));
