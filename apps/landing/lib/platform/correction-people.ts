// The people an approved ship's hours can be corrected for, what each claimed and what each is credited with now. Server only.
import { db } from "./db";
import { loadDeskShip } from "./review-data";
import { creditedByPerson } from "./team-credit";

export async function correctionPeople(seq: number): Promise<{ id: string; name: string; hours: number; claimed: number }[]> {
  const ship = await loadDeskShip({ seq });
  if (!ship) return [];
  const credited = creditedByPerson({ ownerId: ship.owner.id, approvedMinutes: ship.approvedMinutes, journals: ship.journals });
  const rows = await db().person.findMany({ where: { id: { in: [...credited.keys()] } }, select: { id: true, displayName: true } });
  const names = new Map(rows.map((row) => [row.id, row.displayName]));
  const toHours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
  return [...credited].map(([id, person]) => ({ id, name: names.get(id) ?? "Former teammate", hours: toHours(person.now), claimed: toHours(person.claimed) }));
}
