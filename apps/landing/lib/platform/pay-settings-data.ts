// Storage for reviewer pay (rules in pay-settings.ts) and paying out what reviewers have earned.
import type { Prisma } from "../generated/prisma/client";
import { recordAudit } from "./audit";
import { db } from "./db";
import { tell } from "./notices";
import { DEFAULT_PAY, checkPaySettings, type PaySettings } from "./pay-settings";
import { creditStaffPay, oreOf, payoutTenths } from "./staff-pay";

type Client = Prisma.TransactionClient | ReturnType<typeof db>;

export async function loadPaySettings(client: Client = db()): Promise<PaySettings> {
  const row = await client.paySetting.findUnique({ where: { id: "pay" } });
  if (!row) return DEFAULT_PAY;
  const checked = checkPaySettings(row.settings as Record<string, unknown>);
  return checked.ok ? checked.value : DEFAULT_PAY;
}

export async function savePaySettings(input: Record<string, unknown>, actorId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  return db().$transaction(async (tx) => {
    const before = await loadPaySettings(tx);
    // The rates form leaves automatic payouts as they are; only the switch sends it.
    const checked = checkPaySettings({ autoPay: before.autoPay, ...input });
    if (!checked.ok) return checked;
    const settings = checked.value as unknown as Prisma.InputJsonValue;
    await tx.paySetting.upsert({ where: { id: "pay" }, create: { id: "pay", settings, updatedById: actorId }, update: { settings, updatedById: actorId } });
    await recordAudit(tx, { actorId, action: "pay_settings.update", targetType: "pay_settings", targetId: "pay", reason: "An owner changed reviewer pay.", before: before as unknown as Prisma.InputJsonValue, after: settings });
    return { ok: true as const };
  });
}

export async function setAutoPay(autoPay: boolean, actorId: string) {
  return savePaySettings({ ...(await loadPaySettings()), autoPay }, actorId);
}

const VERDICT_KINDS = ["approve", "needs-changes", "ban"];

export type Payable = { reviewerId: string; ids: string[]; ore: number; waiting: number };

// What each reviewer has earned and not been paid. A first-pass approval's pay waits for the final verdict, and an overturned
// first pass keeps its pay (owner decision, 22 Nov 2026): it is due once any later verdict is recorded on that ship, or the ship
// is approved.
export async function payableByReviewer(client: Client = db()): Promise<Payable[]> {
  const pending = await client.reviewPayout.findMany({ where: { status: "pending" }, orderBy: { createdAt: "asc" } });
  const projects = [...new Set(pending.flatMap((row) => (row.kind === "first-pass-approve" && row.projectId ? [row.projectId] : [])))];
  const [later, approved] = await Promise.all([
    client.reviewPayout.findMany({ where: { projectId: { in: projects }, kind: { in: VERDICT_KINDS } }, select: { projectId: true, createdAt: true } }),
    client.project.findMany({ where: { id: { in: projects }, status: "approved" }, select: { id: true } }),
  ]);
  const done = new Set(approved.map((project) => project.id));
  const settled = (row: (typeof pending)[number]) => done.has(row.projectId ?? "") || later.some((verdict) => verdict.projectId === row.projectId && verdict.createdAt > row.createdAt);
  const out = new Map<string, { reviewerId: string; ids: string[]; ore: number; waiting: number }>();
  for (const row of pending) {
    const entry = out.get(row.reviewerId) ?? { reviewerId: row.reviewerId, ids: [], ore: 0, waiting: 0 };
    out.set(row.reviewerId, entry);
    if (row.kind === "first-pass-approve" && !settled(row)) {
      entry.waiting += payoutTenths(row);
    } else {
      entry.ids.push(row.id);
      entry.ore += payoutTenths(row);
    }
  }
  // Added up in tenths, handed out in Ore.
  return [...out.values()].map((entry) => ({ ...entry, ore: oreOf(entry.ore), waiting: oreOf(entry.waiting) }));
}

// Unless an owner switched automatic payouts off, pay goes onto balances as verdicts land, as in Pixl. Called in the verdict's own transaction once a verdict other than a
// first-pass approval is recorded: that settles every pending row on the ship, the first reviewer's included (an overturned
// first pass keeps its pay). No projectId on the entry, so a later unship never takes review pay back as builder hours.
export async function settleShipPay(tx: Prisma.TransactionClient, projectId: string, title: string, now: Date): Promise<void> {
  if (!(await loadPaySettings(tx)).autoPay) return;
  // One order for every verdict, so two of them cannot wait on each other's reviewers.
  const rows = await tx.reviewPayout.findMany({ where: { projectId, status: "pending" }, orderBy: [{ reviewerId: "asc" }, { id: "asc" }] });
  for (const row of rows) {
    const changed = await tx.reviewPayout.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "paid", paidAt: now } });
    if (changed.count !== 1) continue;
    await creditStaffPay(tx, { personId: row.reviewerId, tenths: payoutTenths(row), source: "review", reason: `Review pay: ${title}` }, now);
  }
}

// Puts one reviewer's due pay on their Ore balance and marks those rows paid, in one step.
export async function payReviewer(reviewerId: string, actorId: string, now: Date = new Date()): Promise<{ ok: true; ore: number } | { ok: false; message: string }> {
  // Not Serializable: that would read the running staff total from before the lock in creditStaffPay. Paying twice is stopped by
  // the pending-only update below.
  const result = await db().$transaction(
    async (tx) => {
      const due = (await payableByReviewer(tx)).find((entry) => entry.reviewerId === reviewerId);
      if (!due || due.ore <= 0) return { ok: false as const, message: "Nothing is due for that reviewer." };
      const changed = await tx.reviewPayout.updateMany({ where: { id: { in: due.ids }, status: "pending" }, data: { status: "paid", paidAt: now } });
      if (changed.count !== due.ids.length) throw new Error("That pay changed while you were paying it. Try again.");
      await creditStaffPay(tx, { personId: reviewerId, tenths: Math.round(due.ore * 10), source: "review", reason: `Review pay: ${due.ids.length} verdicts.` }, now);
      await recordAudit(tx, { actorId, action: "review_payout.pay", targetType: "person", targetId: reviewerId, reason: "An owner paid a reviewer.", after: { amountOre: due.ore, payouts: due.ids.length } });
      return { ok: true as const, ore: due.ore };
    },
  );
  if (result.ok) await tell(reviewerId, "staff-pay", { title: `${result.ore} Ore of review pay`, body: "It is on your Ore balance. Thanks for keeping the queue moving.", href: "/dashboard/ledger" }, `review-pay-out:${reviewerId}:${now.getTime()}`);
  return result;
}
