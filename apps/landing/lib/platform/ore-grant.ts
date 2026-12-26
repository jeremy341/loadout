// An owner gives Ore to a person or takes it back, with a reason (Pixl's manual pixel change). It is a ledger adjustment:
// nothing is edited, so a mistake is undone by the opposite entry.
import { recordAudit } from "./audit";
import { db } from "./db";
import { tell } from "./notices";
import { lockPeople } from "./project-credit-data";

export const ORE_GRANT_MAX = 10_000;
export const ORE_REASON_MAX = 200;

export type OreGrantInput = { who: string; amount: string; direction: string; reason: string };
type Result = { ok: true; message: string } | { ok: false; message: string };

const refuse = (message: string): Result => ({ ok: false, message });

export function checkOreGrant(input: OreGrantInput): { ok: true; amount: number; reason: string } | { ok: false; message: string } {
  const amount = Number(input.amount);
  const reason = input.reason.trim();
  if (!Number.isInteger(amount) || amount < 1 || amount > ORE_GRANT_MAX) return { ok: false, message: `Give a whole number of Ore from 1 to ${ORE_GRANT_MAX}.` };
  if (!reason) return { ok: false, message: "Write a reason. The person sees it." };
  if (reason.length > ORE_REASON_MAX) return { ok: false, message: `Keep the reason under ${ORE_REASON_MAX} characters.` };
  return { ok: true, amount: input.direction === "deduct" ? -amount : amount, reason };
}

// who: a person id, or a handle with or without @.
export async function changeOre(input: OreGrantInput, actorId: string, now: Date = new Date()): Promise<Result> {
  const checked = checkOreGrant(input);
  if (!checked.ok) return checked;
  const key = input.who.trim().replace(/^@/, "");
  let told: { id: string; entry: string } | null = null;
  const result = await db().$transaction(async (tx) => {
      const person = await tx.person.findFirst({ where: { OR: [{ id: key }, { handle: key.toLowerCase() }] }, select: { id: true, displayName: true } });
      if (!person) return refuse("No account has that handle.");
      if (person.id === actorId) return refuse("You can't change your own Ore. Ask another owner.");
      // The same row lock a shop order takes, so a take-back cannot race a purchase below zero.
      await lockPeople(tx, [person.id]);
      if (checked.amount < 0) {
        const held = await tx.ledgerEntry.aggregate({ where: { personId: person.id, status: "confirmed" }, _sum: { amountOre: true } });
        const balance = held._sum.amountOre ?? 0;
        if (balance + checked.amount < 0) return refuse(`They only have ${Math.max(0, balance)} Ore to take back.`);
      }
      const entry = await tx.ledgerEntry.create({ data: { personId: person.id, amountOre: checked.amount, status: "confirmed", kind: "adjustment", reason: checked.reason, confirmedAt: now } });
      told = { id: person.id, entry: entry.id };
      await recordAudit(tx, { actorId, action: checked.amount > 0 ? "ore.grant" : "ore.deduct", targetType: "person", targetId: person.id, reason: checked.reason, after: { amountOre: checked.amount } });
      return { ok: true as const, message: `${checked.amount > 0 ? `Gave ${checked.amount} Ore to` : `Took ${-checked.amount} Ore from`} ${person.displayName}.` };
  });
  // Pixl tells the person about a manual change; so does LOADOUT, after the change is saved.
  const sent = told as { id: string; entry: string } | null;
  if (result.ok && sent) {
    await tell(sent.id, "team-message", { title: checked.amount > 0 ? `${checked.amount} Ore added to your balance` : `${-checked.amount} Ore taken from your balance`, body: `Reason: ${checked.reason}`, href: "/dashboard/ledger" }, `ore:${sent.entry}`);
  }
  return result;
}
