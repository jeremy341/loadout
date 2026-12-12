// The project's journal lock. A ship and every journal write (entry, lapse link, photo) take it before they check whether the journal may
// still change, and they make their write inside the same transaction. Each check and the write it guards therefore happen in one order
// with the other: a ship checks every journal change that committed before it, and a change that comes after the ship finds the project
// submitted. media-data.ts keys its photo writes on the same string, so photos and ships also serialise.
import type { Prisma } from "../generated/prisma/client";

export async function lockProjectJournal(tx: Prisma.TransactionClient, projectId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`journal-media:${projectId}`}))`;
}
