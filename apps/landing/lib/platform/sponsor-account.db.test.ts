import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { createSponsorGuest, deleteExpiredSponsorGuests } from "./sponsor-account";
import { SPONSOR_TTL_MS } from "./sponsor-login";

// Needs a database. Creates real rows and removes everything it created.
const ids: string[] = [];
let bystander: string | null = null;

describe.skipIf(!process.env.DATABASE_URL)("sponsor guest cleanup", () => {
  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: [...ids, ...(bystander ? [bystander] : [])] } } });
  });

  test("deletes an expired guest with the projects it wrote, and leaves a fresh guest and other people alone", async () => {
    const prisma = db();
    const old = await createSponsorGuest();
    const fresh = await createSponsorGuest();
    ids.push(old, fresh);
    const other = await prisma.person.create({ data: { email: `sponsor-test-bystander-${Date.now()}@example.test`, displayName: "Bystander" }, select: { id: true } });
    bystander = other.id;
    // A bystander whose address merely ends like a guest, but who has no sponsor role, is never touched.
    const lookalike = await prisma.person.create({ data: { email: `lookalike-${Date.now()}@guest.loadout.invalid`, displayName: "Lookalike" }, select: { id: true } });
    ids.push(lookalike.id);

    const project = await prisma.project.create({ data: { ownerId: old, title: "Guest project", description: "temp", track: "Tools" }, select: { id: true } });
    const now = new Date();
    await prisma.person.update({ where: { id: old }, data: { createdAt: new Date(now.getTime() - SPONSOR_TTL_MS - 1000) } });
    await prisma.person.update({ where: { id: lookalike.id }, data: { createdAt: new Date(now.getTime() - SPONSOR_TTL_MS - 1000) } });

    const result = await deleteExpiredSponsorGuests(now);
    expect(result.removed).toBeGreaterThanOrEqual(1);
    expect(await prisma.person.findUnique({ where: { id: old } })).toBeNull();
    expect(await prisma.project.findUnique({ where: { id: project.id } })).toBeNull();
    expect(await prisma.person.findUnique({ where: { id: fresh } })).not.toBeNull();
    expect(await prisma.person.findUnique({ where: { id: other.id } })).not.toBeNull();
    expect(await prisma.person.findUnique({ where: { id: lookalike.id } })).not.toBeNull();
  });
});
