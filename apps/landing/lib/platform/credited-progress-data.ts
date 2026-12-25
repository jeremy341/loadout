// The one read of a person's approved project time. Server only, read only. Track progress (levels, Track XP, the bot and
// /api/v1/me/tracks, through ownTrackProjects), the shop (discounts and requisitions, getEarnedShopProgress) and Custom Orders
// (eligibility and requisition hours) all read it, so they cannot drift apart.
//
//   creditedProjects(client, personId) -> { track, approvedMinutes, owned }[]
//
// The rule:
// - Approved time goes to whoever did the work (team-credit decision 5, 10 Dec 2026). A journal author is credited the minutes their
//   approved entries kept, less their part of any lowered verdict total (totalCutMinutes); the builder gets the project's
//   approved minutes less their teammates' share. A solo project gives its builder its approved minutes.
// - Approved minutes are cumulative and stay on the project through an update: a project counts while its update is a draft, in the
//   queue or in review, not only while its status is "approved". A first ship has no approved minutes until its final approval.
// - A banned project counts nowhere: not for its builder and not for a teammate. The Ore it already paid stays on the ledger (a ban
//   takes nothing back); see plans/ROADMAP.md, bans.
import type { Prisma } from "../generated/prisma/client";

export type CreditedProject = { track: string | null; approvedMinutes: number; owned: boolean };
type Reader = Pick<Prisma.TransactionClient, "$queryRaw">;

export async function creditedProjects(client: Reader, personId: string): Promise<CreditedProject[]> {
  const rows = await client.$queryRaw<{ track: string | null; approvedMinutes: number | bigint; owned: boolean }[]>`
    SELECT p."track", p."ownerId" = ${personId} AS "owned",
      CASE WHEN p."ownerId" = ${personId}
        THEN GREATEST(p."approvedMinutes" - COALESCE((
          SELECT SUM(GREATEST(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5)) - j."totalCutMinutes", 0)) FROM "JournalEntry" j
          WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" <> ${personId}), 0), 0)
        ELSE COALESCE((
          SELECT SUM(GREATEST(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5)) - j."totalCutMinutes", 0)) FROM "JournalEntry" j
          WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}), 0)
      END::int AS "approvedMinutes"
    FROM "Project" p
    WHERE p."bannedAt" IS NULL AND p."status" <> 'banned' AND (p."ownerId" = ${personId} OR EXISTS (
      SELECT 1 FROM "JournalEntry" j WHERE j."projectId" = p."id" AND j."status" = 'approved' AND j."authorId" = ${personId}))
  `;
  return rows.map((row) => ({ track: row.track, approvedMinutes: Number(row.approvedMinutes), owned: row.owned }));
}

// Every person's credited minutes per track in one read, for the Budget page. The same rule as creditedProjects, worked for everyone at
// once: an owner gets the project's approved minutes less their teammates' kept minutes, and each teammate gets their own kept minutes.
// credited-progress.db.test.ts checks the two agree. Rows with no minutes are left out.
export type CreditedTrackMinutes = { personId: string; track: string | null; minutes: number };

export async function creditedTrackMinutesForAll(client: Reader): Promise<CreditedTrackMinutes[]> {
  const rows = await client.$queryRaw<{ personId: string; track: string | null; minutes: number | bigint }[]>`
    WITH kept AS (
      SELECT j."projectId", j."authorId", SUM(GREATEST(COALESCE(j."keptMinutes", FLOOR(j."hours" * 60 + 0.5)) - j."totalCutMinutes", 0)) AS "m"
      FROM "JournalEntry" j WHERE j."status" = 'approved' GROUP BY j."projectId", j."authorId"
    ), live AS (
      SELECT p."id", p."track", p."ownerId", p."approvedMinutes" FROM "Project" p WHERE p."bannedAt" IS NULL AND p."status" <> 'banned'
    ), credited AS (
      SELECT p."ownerId" AS "personId", p."track",
        GREATEST(p."approvedMinutes" - COALESCE((SELECT SUM(k."m") FROM kept k WHERE k."projectId" = p."id" AND k."authorId" <> p."ownerId"), 0), 0) AS "minutes"
      FROM live p
      UNION ALL
      SELECT k."authorId", p."track", k."m" FROM kept k JOIN live p ON p."id" = k."projectId" WHERE k."authorId" <> p."ownerId"
    )
    SELECT "personId", "track", SUM("minutes")::int AS "minutes" FROM credited GROUP BY "personId", "track" HAVING SUM("minutes") > 0
  `;
  return rows.map((row) => ({ personId: row.personId, track: row.track, minutes: Number(row.minutes) }));
}

// The builder's own projects with approved time: the "approved project" count Custom Orders asks for. A team project does not add
// to a teammate's count (team-credit open question 5).
export function approvedProjectCount(projects: readonly CreditedProject[]): number {
  return projects.filter((project) => project.owned && project.approvedMinutes > 0).length;
}
