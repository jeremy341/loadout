// The frozen copy of a ship's Hackatime days. Server only. submitShip writes it; every review figure reads it while the ship is
// locked, so time coded after submitting changes nothing. An open ship (draft, sent back) reads the live rows again.
import type { Prisma } from "../../generated/prisma/client";
import { db } from "../db";
import { isLocked } from "../ship";

type Frozen = { id: string; status: string; submittedAt: Date | null; hoursFrozenAt: Date | null };
export type ShipHourRow = { personId: string; hackatimeName: string; day: Date; seconds: number };

/** When the figures were fixed, or null while the ship reads live time. */
export function frozenAt(ship: Omit<Frozen, "id">): Date | null {
  const { submittedAt, hoursFrozenAt, status } = ship;
  return submittedAt && hoursFrozenAt && hoursFrozenAt.getTime() === submittedAt.getTime() && isLocked(status) ? hoursFrozenAt : null;
}

export async function freezeShipHours(tx: Prisma.TransactionClient, projectId: string, personIds: readonly string[], at: Date): Promise<void> {
  const mapped = await tx.hackatimeProject.findMany({ where: { projectId, personId: { in: [...personIds] } }, select: { personId: true, name: true } });
  const rows = mapped.length
    ? await tx.hoursDay.findMany({
        where: { source: "hackatime", day: { lte: at }, OR: mapped.map((row) => ({ personId: row.personId, hackatimeName: row.name })) },
        select: { personId: true, hackatimeName: true, day: true, seconds: true },
      })
    : [];
  await tx.shipHoursDay.deleteMany({ where: { projectId } });
  if (rows.length > 0) await tx.shipHoursDay.createMany({ data: rows.map((row) => ({ projectId, ...row })) });
  await tx.project.update({ where: { id: projectId }, data: { hoursFrozenAt: at } });
}

/**
 * The rows a ship's review reads. For a frozen ship, the live rows of the Hackatime projects mapped to it are swapped for the
 * frozen copy; rows of other projects stay, since the daily rules read them for context only.
 */
export async function shipHourRows<Row extends ShipHourRow>(ship: Frozen, live: readonly Row[], mapped: readonly { personId: string; name: string; projectId: string | null }[]): Promise<(Row | ShipHourRow)[]> {
  if (!frozenAt(ship)) return [...live];
  const own = new Set(mapped.filter((row) => row.projectId === ship.id).map((row) => `${row.personId}\n${row.name}`));
  const stored = await db().shipHoursDay.findMany({ where: { projectId: ship.id }, select: { personId: true, hackatimeName: true, day: true, seconds: true } });
  return [...live.filter((row) => !own.has(`${row.personId}\n${row.hackatimeName}`)), ...stored];
}
