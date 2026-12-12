// Local development data for the Ore ledger and the journal, so those pages are not empty. Dev only: called from
// scripts/seed-local-accounts.ts, which refuses to run unless local test accounts are on. Idempotent: ledger rows are inserted on
// fixed ids and never changed on a rerun (the ledger is append-only); journal rows are upserted.
// Every ledger row is kind "dev_seed" and says "Sample" in its reason. Real approved hours do not exist yet, so these are not them.
import type { PrismaClient } from "../generated/prisma/client";
import { db } from "./db";
import { localTestAccountsEnabled } from "./local-accounts";

const BUILDER_EMAIL = "builder@loadout.test";
const DAY = 24 * 60 * 60 * 1000;

export const SEED_LEDGER = [
  { id: "seed-ledger-1", amountOre: 240, status: "confirmed", daysAgo: 9, reason: "Ore for 24 approved hours." },
  { id: "seed-ledger-2", amountOre: -120, status: "confirmed", daysAgo: 6, reason: "Spent on a shop item." },
  { id: "seed-ledger-3", amountOre: 50, status: "confirmed", daysAgo: 3, reason: "A Toolbelt reward." },
  { id: "seed-ledger-4", amountOre: 80, status: "pending", daysAgo: 1, reason: "8 hours waiting for review." },
] as const;

export const SEED_JOURNAL = [
  { id: "seed-journal-1", projectId: "seed-mini-router", title: "Packet parser", body: "Wrote the first packet parser and a table of test frames.", hours: 3.5, daysAgo: 4 },
  { id: "seed-journal-2", projectId: "seed-mini-router", title: "Routing table", body: "Added longest prefix match to the routing table.", hours: 2.25, daysAgo: 1 },
] as const;

// The client is a parameter (default: the app client) so a test can pass a fake without mocking ./db for every test file that runs
// after it in the same process.
export async function seedLocalLedger(
  prisma: Pick<PrismaClient, "person" | "ledgerEntry" | "project" | "journalEntry"> = db(),
): Promise<{ ledger: number; journal: number }> {
  if (!localTestAccountsEnabled()) throw new Error("Local test accounts are off; not seeding the ledger.");
  const person = await prisma.person.findUnique({ where: { email: BUILDER_EMAIL }, select: { id: true } });
  if (!person) throw new Error("Seed the local test accounts first.");
  const now = Date.now();

  await prisma.ledgerEntry.createMany({
    data: SEED_LEDGER.map((row) => {
      const createdAt = new Date(now - row.daysAgo * DAY);
      return {
        id: row.id,
        personId: person.id,
        amountOre: row.amountOre,
        status: row.status,
        kind: "dev_seed",
        reason: row.reason,
        createdAt,
        confirmedAt: row.status === "confirmed" ? createdAt : null,
      };
    }),
    skipDuplicates: true,
  });
  for (const row of SEED_JOURNAL) {
    const project = await prisma.project.findUnique({ where: { id: row.projectId }, select: { id: true } });
    if (!project) continue;
    await prisma.journalEntry.upsert({
      where: { id: row.id },
      create: { id: row.id, projectId: row.projectId, authorId: person.id, title: row.title, body: row.body, hours: row.hours, createdAt: new Date(now - row.daysAgo * DAY) },
      update: { title: row.title, body: row.body, hours: row.hours },
    });
  }
  return { ledger: SEED_LEDGER.length, journal: SEED_JOURNAL.length };
}
