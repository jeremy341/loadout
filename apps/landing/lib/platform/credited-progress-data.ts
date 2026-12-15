// The one read of a person's approved project time. Server only, read only. Track progress (levels, Track XP, the bot and
// /api/v1/me/tracks, through ownTrackProjects), the shop (discounts and requisitions, getEarnedShopProgress) and Custom Orders
// (eligibility and requisition hours) all read it, so they cannot drift apart.
//
//   creditedProjects(client, personId) -> { track, approvedMinutes, owned }[]
//
// The rule:
// - Approved time goes to whoever did the work (team-credit decision 5, 10 Dec 2026). A journal author is credited the minutes their
//   approved entries kept; the builder gets the project's approved minutes less their teammates' share. A solo project gives its
//   builder its approved minutes.
// - Approved minutes are cumulative and stay on the project through an update: a project counts while its update is a draft, in the
//   queue or in review, not only while its status is "approved". A first ship has no approved minutes until its final approval.
// - A banned project counts nowhere: not for its builder and not for a teammate. The Ore it already paid stays on the ledger (a ban
//   takes nothing back); see plans/02-economy-and-rewards.md section 12.1.
import type { Prisma } from "../generated/prisma/client";

export type CreditedProject = { track: string | null; approvedMinutes: number; owned: boolean };
type Reader = Pick<Prisma.TransactionClient, "$queryRaw">;

export async function creditedProjects(client: Reader, personId: string): Promise<CreditedProject[]> {
  const rows = await client.$queryRaw<{ track: string | null; approvedMinutes: number | bigint; owned: boolean }[]>`
    SELECT p."track", p."ownerId" = ${personId} AS "owned",
      CASE WHEN p."ownerId" = ${personId}
        THEN GREATEST(p."approvedMinutes" - COALESCE((
          SELECT SUM(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5))) FROM "JournalEntry" j
          WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" <> ${personId}), 0), 0)
        ELSE COALESCE((
          SELECT SUM(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5))) FROM "JournalEntry" j
          WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}), 0)
      END::int AS "approvedMinutes"
    FROM "Project" p
    WHERE p."bannedAt" IS NULL AND p."status" <> 'banned' AND (p."ownerId" = ${personId} OR EXISTS (
      SELECT 1 FROM "JournalEntry" j WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}))
  `;
  return rows.map((row) => ({ track: row.track, approvedMinutes: Number(row.approvedMinutes), owned: row.owned }));
}

// The builder's own projects with approved time: the "approved project" count Custom Orders asks for. A team project does not add
// to a teammate's count (team-credit open question 5).
export function approvedProjectCount(projects: readonly CreditedProject[]): number {
  return projects.filter((project) => project.owned && project.approvedMinutes > 0).length;
}
