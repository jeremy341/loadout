// The integrity flags on real ships, for the Fraud reviews tab and the queue filter: evidence flags nobody has dismissed
// (evidence-flags.ts) and a double-dip check whose latest run is flagged. Server only. A flag is a reason to look, never a verdict.
import { LIVE_PROJECT } from "../project-shelf";
import { db } from "../db";
import { kindOfTrack } from "../review-decisions";
import { queueAllows, type ReviewQueueScope } from "@/lib/reviewer/access";
import { flagInputFor } from "./evidence-flags-data";
import { evidenceFlags } from "./evidence-flags";

export type RealIntegrityFlag = {
  projectId: number;
  title: string;
  builder: string;
  status: string;
  kind: "evidence" | "double-dip";
  headline: string;
  detail: string;
};

// Only ships still being reviewed: a decided ship has nothing left to look into here.
const IN_REVIEW = ["submitted", "in-review", "second-pass"];
const CONCURRENCY = 4;

// `viewerId`'s own ships and the ones they are on or invited to are left out, so nobody reads the flags raised about their own work. So are
// ships outside the viewer's review queues, which they can't open.
export async function listRealIntegrityFlags(viewerId: string, queues: ReviewQueueScope): Promise<RealIntegrityFlag[]> {
  const all = await db().project.findMany({
    where: {
      status: { in: IN_REVIEW },
      ...LIVE_PROJECT,
      ownerId: { not: viewerId },
      collaborators: { none: { personId: viewerId, status: { in: ["accepted", "invited"] } } },
    },
    select: { id: true, seq: true, title: true, status: true, track: true, owner: { select: { displayName: true } } },
    orderBy: [{ submittedAt: "asc" }, { seq: "asc" }],
  });
  const ships = all.filter((ship) => queueAllows(queues, kindOfTrack(ship.track)));
  if (ships.length === 0) return [];
  const ids = ships.map((ship) => ship.id);
  const [dismissals, checks] = await Promise.all([
    db().evidenceFlagDismissal.findMany({ where: { projectId: { in: ids } }, select: { projectId: true, key: true } }),
    db().fraudCheck.findMany({
      where: { projectId: { in: ids }, kind: "double-dip" },
      orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
      select: { projectId: true, status: true, summary: true },
    }),
  ]);
  const dismissed = new Set(dismissals.map((row) => `${row.projectId}:${row.key}`));
  const latestCheck = new Map<string, (typeof checks)[number]>();
  for (const check of checks) if (!latestCheck.has(check.projectId)) latestCheck.set(check.projectId, check);

  const perShip: RealIntegrityFlag[][] = ships.map(() => []);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, ships.length) }, async () => {
      while (next < ships.length) {
        const index = next++;
        const ship = ships[index];
        const base = { projectId: ship.seq, title: ship.title, builder: ship.owner.displayName, status: ship.status };
        const check = latestCheck.get(ship.id);
        if (check?.status === "flagged") {
          perShip[index].push({ ...base, kind: "double-dip", headline: "Possible double dip", detail: check.summary ?? "Open the ship to see the match." });
        }
        const loaded = await flagInputFor(db(), ship.id);
        for (const flag of loaded ? evidenceFlags(loaded.input) : []) {
          if (!dismissed.has(`${ship.id}:${flag.key}`)) perShip[index].push({ ...base, kind: "evidence", headline: flag.title, detail: flag.what });
        }
      }
    }),
  );
  return perShip.flat();
}
