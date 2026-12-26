// Throwaway: made-up ships and orders for the browser walkthrough.
import { writeFileSync } from "node:fs";
import { db } from "../lib/platform/db";
import { runAutoTidy } from "../lib/platform/jobs/jobs/auto-tidy";
import { seedRefusal } from "../lib/platform/seed-guard";
const refusal = seedRefusal();
if (refusal) throw new Error(refusal);
const DAY = 86_400_000;
const now = new Date();
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const account = async (email: string) => (await db().person.findUniqueOrThrow({ where: { email }, select: { id: true } })).id;
const [builder, owner, reviewer, final, fulfiller] = await Promise.all(["builder", "staff", "reviewer", "final", "fulfiller"].map((name) => account(`${name}@loadout.test`)));
const other = await db().person.upsert({ where: { email: "walk-other@example.test" }, create: { email: "walk-other@example.test", displayName: "Sample Builder", handle: "walk-sample" }, update: {} });
await db().person.update({ where: { id: builder }, data: { slackId: "U0WALKTEST1" } });

const BODY = "Read the log format, wrote a parser for the header lines and the body, and checked it against sample files. ".repeat(12);
type Entry = { hours: number; status?: string; keptMinutes?: number | null; reviewAction?: string | null };
async function ship(title: string, ownerId: string, data: Record<string, unknown>, entries: Entry[] = [{ hours: 6 }]) {
  const row = await db().project.create({
    data: {
      ownerId, title, description: "A small tool that turns a messy log file into a tidy table for quick reading by people.", track: "Tools",
      repoUrl: "https://github.com/jeremy341/loadout", demoUrl: "https://example.com/demo",
      submittedAt: ago(2), firstShippedAt: ago(2), statusChangedAt: ago(1), createdAt: ago(40), ...data,
      journal: { create: entries.map((entry, i) => ({ authorId: ownerId, title: `Work ${i + 1}`, body: BODY, createdAt: ago(20 - i), status: "logged", ...entry })) },
    } as never,
    select: { id: true, seq: true },
  });
  return row;
}
const parked = { status: "fraud-review", firstPassBy: reviewer, firstPassAt: ago(1), firstPassNote: "Real work.", firstPassMinutes: 360 };
const out: Record<string, { id: string; seq: number }> = {};
out.skipOwner = await ship("Walk skip owner", other.id, parked);
out.skipFinal = await ship("Walk skip final", other.id, parked);
out.notes = await ship("Walk note lines", builder, { status: "submitted" });
await db().fraudCheck.create({ data: { projectId: out.notes.id, kind: "precheck", status: "flagged", summary: "Two things to fix.", detail: { findings: [{ id: "readme", label: "The README has no run steps" }, { id: "demo", label: "The demo address shows an empty page" }] } } });
out.update = await ship("Walk update hours", builder, { status: "needs-changes", isUpdate: true, approvedMinutes: 600, firstShippedAt: ago(30), reviewNote: "Before this can be approved, please fix:\n- The README has no run steps\n- The demo address shows an empty page", reviewReason: null },
  [{ hours: 10, status: "approved", keptMinutes: 600 }, { hours: 6, keptMinutes: 0, reviewAction: "cut" }]);
out.updateShort = await ship("Walk update short", builder, { status: "needs-changes", isUpdate: true, approvedMinutes: 600, firstShippedAt: ago(30), reviewNote: "Add more." },
  [{ hours: 10, status: "approved", keptMinutes: 600 }, { hours: 4, keptMinutes: 0, reviewAction: "cut" }]);
for (const [key, title] of [["flagShown", "Walk flag shown"], ["flagHidden", "Walk flag hidden"]] as const) {
  out[key] = await ship(title, other.id, { status: "submitted" });
  await db().fraudCheck.create({ data: { projectId: out[key].id, kind: "double-dip", status: "flagged", summary: `${title}: matches an earlier project.` } });
}
await db().projectCollaborator.create({ data: { projectId: out.flagHidden.id, personId: owner, status: "invited", invitedById: other.id } });
out.extended = await ship("Walk extension", builder, { status: "submitted", submittedAt: ago(1), deadlineExtendedUntil: new Date(now.getTime() + 5 * DAY) });
out.lastOne = await ship("Walk no extension", builder, { status: "submitted", submittedAt: ago(1) });

// Orders claimed over five days ago: one approved over budget yesterday, one simply idle. Then the hourly job runs.
await db().fulfiller.upsert({ where: { personId: fulfiller }, create: { personId: fulfiller, addedById: owner }, update: {} });
const item = await db().shopItem.findFirstOrThrow({ where: { active: true, id: { not: "reviewer-food-grant" } }, orderBy: { id: "asc" }, select: { id: true } });
for (const [number, events] of [["LO-9201", [["placed", 10], ["flagged", 9], ["flag_cleared", 1]]], ["LO-9202", [["placed", 10]]]] as const) {
  await db().shopOrder.create({ data: { number, personId: builder, status: "placed", totalOre: 100, createdAt: ago(10), lines: { create: { itemId: item.id, quantity: 1, unitOre: 100, baseUnitOre: 100 } }, events: { create: events.map(([status, days]) => ({ status, at: ago(days), actorId: owner })) }, commitments: { create: { fulfillerId: fulfiller, committedAt: ago(9) } } } as never });
}
console.log("auto-tidy", JSON.stringify(await runAutoTidy(now, {})));

// Orders from several builders, so the Program stats shop charts show (they hide under three builders).
const goods = await db().shopItem.findMany({ where: { active: true, id: { not: "reviewer-food-grant" } }, orderBy: { id: "asc" }, select: { id: true }, take: 12 });
for (let i = 0; i < 12; i++) {
  const buyer = await db().person.create({ data: { email: `walk-buyer-${i}-${Date.now()}@example.test`, displayName: `Sample Buyer ${i + 1}` } });
  await db().shopOrder.create({ data: { number: `LO-93${String(i).padStart(2, "0")}`, personId: buyer.id, status: i % 3 ? "delivered" : "placed", totalOre: 60, region: "Germany", createdAt: ago(i % 6), lines: { create: { itemId: goods[i % goods.length].id, quantity: 1, unitOre: 60, baseUnitOre: 60 } }, events: { create: { status: "placed", at: ago(i % 6) } } } as never });
}

// A reviewer past the first food grant milestone, with Ore to spend.
await db().reviewPayout.createMany({ data: Array.from({ length: 151 }, () => ({ reviewerId: reviewer, kind: "approve", amountOre: 2, status: "paid" })) });
await db().ledgerEntry.create({ data: { personId: reviewer, amountOre: 1_000, status: "confirmed", kind: "dev_seed", reason: "Walkthrough", confirmedAt: now } });
writeFileSync("/tmp/walk.json", JSON.stringify(out));
console.log(JSON.stringify(out), final);
await db().$disconnect();
