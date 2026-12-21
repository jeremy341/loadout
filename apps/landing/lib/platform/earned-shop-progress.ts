// The shop's persisted view of a builder's approved progress and spent Field Requisitions.
// Approved minutes are cumulative across approved ship/update cycles; pending time is not included. The minutes come from
// creditedProjects, the same read track progress and Custom Orders use: a teammate's approved work counts for the teammate, not the
// builder (team-credit decision 5), and a banned project counts for nobody.
import { creditedProjects } from "./credited-progress-data";
import { db } from "./db";
import type { Prisma } from "../generated/prisma/client";
import { TRACKS, type Track } from "./progress";
import { activeSalePercent } from "./shop-sale-data";
import { usedFromRows } from "./shop-rules";
import type { TrackHours } from "./shop";
import type { UsedRequisition } from "./requisitions";

// sale is the shop-wide sale running now (shop-sale.ts), 0 when none: it is read here so every price the builder sees, and the
// checkout transaction, use the same percent.
export type EarnedShopProgress = { approved: TrackHours; usedRequisitions: UsedRequisition[]; sale: number };
type EarnedProgressReadClient = Pick<Prisma.TransactionClient, "$queryRaw" | "requisitionUse" | "shopSale">;

export function approvedTrackHoursFromProjects(
  projects: readonly { track: string | null; approvedMinutes: number }[],
): TrackHours {
  const minutes = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };
  for (const project of projects) {
    if (!project.track || !(TRACKS as readonly string[]).includes(project.track)) continue;
    const track = project.track as Track;
    minutes[track] += Math.max(0, project.approvedMinutes);
  }
  return Object.fromEntries(TRACKS.map((track) => [track, minutes[track] / 60])) as TrackHours;
}

/**
 * Read the viewer's actual shop progress. This deliberately does not use the sample
 * hours shown in early UI prototypes. The checkout transaction re-reads both values
 * while holding its per-person lock before pricing an order.
 */
export async function getEarnedShopProgress(personId: string, client: EarnedProgressReadClient = db()): Promise<EarnedShopProgress> {
  const [projects, requisitionRows, sale] = await Promise.all([
    creditedProjects(client, personId),
    client.requisitionUse.findMany({
      where: {
        personId,
        OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }],
      },
      select: { track: true },
    }),
    activeSalePercent(client),
  ]);

  return { approved: approvedTrackHoursFromProjects(projects), usedRequisitions: usedFromRows(requisitionRows), sale };
}
