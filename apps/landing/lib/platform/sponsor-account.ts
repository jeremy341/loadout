import { randomBytes } from "node:crypto";
import { db } from "./db";
import { isSponsorGuestEmail, SPONSOR_EMAIL_DOMAIN, SPONSOR_NAME, SPONSOR_ROLE, SPONSOR_TTL_MS, sponsorGuestEmail } from "./sponsor-login";

// One private guest account per sign-in, so sponsors never see each other's work and one can leave without taking the others'.
export async function createSponsorGuest(): Promise<string> {
  const person = await db().person.create({
    data: {
      email: sponsorGuestEmail(randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x")),
      displayName: SPONSOR_NAME,
      roles: { create: { role: SPONSOR_ROLE } },
    },
    select: { id: true },
  });
  return person.id;
}

// Deletes every guest account older than the time to live. The account's sessions, projects, journal entries and the rest cascade with
// it. Guests can place no orders and earn no Ore, so none of the rows that block a deletion (ledger, orders, requisitions) exist for
// them; a guest that somehow has one is left alone and reported as not removed. Only accounts that carry the sponsor role AND the
// reserved guest address are touched.
export async function deleteExpiredSponsorGuests(now: Date = new Date()): Promise<{ removed: number; skipped: number }> {
  const prisma = db();
  const due = await prisma.person.findMany({
    where: {
      email: { endsWith: `@${SPONSOR_EMAIL_DOMAIN}` },
      roles: { some: { role: SPONSOR_ROLE } },
      createdAt: { lt: new Date(now.getTime() - SPONSOR_TTL_MS) },
    },
    select: { id: true, email: true },
    take: 200,
  });
  let removed = 0;
  let skipped = 0;
  for (const person of due) {
    if (!isSponsorGuestEmail(person.email)) continue;
    try {
      await prisma.person.delete({ where: { id: person.id } });
      removed += 1;
    } catch {
      skipped += 1;
    }
  }
  return { removed, skipped };
}
