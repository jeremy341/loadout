// The sidebar core box's two reads, both scoped to one builder's own projects. Pass the signed-in person only.
import { cache } from "react";
import { LIVE_PROJECT } from "./project-shelf";
import { ownTrackProjects } from "./api-v1/queries-data";
import { coreModel, WAITING_STATUSES, type Core } from "./core-box";
import { db } from "./db";

// Waiting time is the logged journal time not yet approved on the projects that are with a reviewer. The Ore ledger cannot say
// this: it holds pending Ore only after a first pass, so a project still in the queue would count as nothing.
// Kept for one request: the sidebar and the Projects page both ask.
export const coreForPerson = cache(async (personId: string): Promise<Core> => {
  const [projects, waiting] = await Promise.all([
    ownTrackProjects(personId),
    db().journalEntry.aggregate({
      where: { authorId: personId, status: { not: "approved" }, project: { ...LIVE_PROJECT, status: { in: [...WAITING_STATUSES] } } },
      _sum: { hours: true },
    }),
  ]);
  return coreModel(projects, waiting._sum.hours ?? 0);
});
