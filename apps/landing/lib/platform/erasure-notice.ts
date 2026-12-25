// Erasure goes ahead after its grace period whatever the review desk is doing (owner decision), so the desk is told when it is about
// to reach a ship that is still on hold or has a ban proposal nobody has decided. Server only (uses the database); for reviewer
// pages only, and it writes nothing.
//
// API:
//   erasureNotices(seqs, { viewerId, graceDays? }) -> Map<seq, ErasureNotice>
//     A ship is named when its owner or an accepted teammate has an open erasure request, and it is held or has an undecided ban
//     proposal (the desk's own flag, or an open proposal on the ship or on that person). completesAt is the first day the erasure job
//     may run. The viewer's own ships are left out: a builder's request is not their teammates' business.
import { databaseConfigured, db } from "./db";
import { erasureGraceDays, erasureScheduledFor } from "./privacy";

export type ErasureNotice = { completesAt: Date; held: boolean; banProposal: boolean };

export async function erasureNotices(seqs: readonly number[], options: { viewerId: string; graceDays?: number }): Promise<Map<number, ErasureNotice>> {
  const notices = new Map<number, ErasureNotice>();
  if (seqs.length === 0 || !databaseConfigured()) return notices;
  const ships = await db().project.findMany({
    where: { seq: { in: [...seqs] } },
    select: { id: true, seq: true, ownerId: true, heldAt: true, proposedBanBy: true, bannedAt: true, collaborators: { select: { personId: true, status: true } } },
  });
  const teams = ships
    .filter((ship) => ship.ownerId !== options.viewerId && !ship.collaborators.some((member) => member.personId === options.viewerId))
    .map((ship) => ({ ship, members: [ship.ownerId, ...ship.collaborators.filter((member) => member.status === "accepted").map((member) => member.personId)] }));
  const requests = await db().erasureRequest.findMany({
    where: { status: "requested", personId: { in: teams.flatMap((team) => team.members) } },
    select: { personId: true, requestedAt: true, scheduledFor: true },
  });
  if (requests.length === 0) return notices;

  const graceDays = options.graceDays ?? erasureGraceDays();
  const dueByPerson = new Map<string, number>();
  for (const request of requests) {
    const due = Math.max(request.scheduledFor.getTime(), erasureScheduledFor(request.requestedAt, graceDays).getTime());
    dueByPerson.set(request.personId, Math.min(due, dueByPerson.get(request.personId) ?? due));
  }
  const proposals = await db().banProposal.findMany({
    where: { status: "open", OR: [{ projectId: { in: teams.map((team) => team.ship.id) } }, { personId: { in: [...dueByPerson.keys()] } }] },
    select: { personId: true, projectId: true },
  });

  for (const { ship, members } of teams) {
    const erasing = members.filter((id) => dueByPerson.has(id));
    if (erasing.length === 0) continue;
    const held = ship.heldAt !== null;
    const banProposal = (ship.proposedBanBy !== null && ship.bannedAt === null)
      || proposals.some((proposal) => proposal.projectId === ship.id || erasing.includes(proposal.personId));
    if (!held && !banProposal) continue;
    notices.set(ship.seq, { completesAt: new Date(Math.min(...erasing.map((id) => dueByPerson.get(id)!))), held, banProposal });
  }
  return notices;
}
