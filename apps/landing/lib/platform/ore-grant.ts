// An owner gives Ore to a person or takes it back, with a reason (Pixl's manual pixel change). It is a ledger adjustment:
// nothing is edited, so a mistake is undone by the opposite entry.
import { recordAudit } from "./audit";
import { db } from "./db";
import { tell } from "./notices";
import { lockPeople } from "./project-credit-data";

export const ORE_GRANT_MAX = 10_000;
export const ORE_REASON_MAX = 200;
export const ORE_REPEAT_MS = 60_000;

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
      // Two tabs or a double submit send the same change twice. Under the lock the second sees the first and is refused, unless the
      // first has been undone.
      const same = await tx.ledgerEntry.findMany({
        where: { personId: person.id, kind: "adjustment", amountOre: checked.amount, reason: checked.reason, confirmedAt: { gt: new Date(now.getTime() - ORE_REPEAT_MS) } },
        select: { id: true },
      });
      if (same.length) {
        const undos = await tx.auditEvent.findMany({ where: { targetType: "person", targetId: person.id, action: "ore.undo" }, select: { after: true } });
        const undone = new Set(undos.map((event) => (event.after as { undoes?: string } | null)?.undoes));
        if (same.some((entry) => !undone.has(entry.id))) return refuse("That exact change was just made. To make it again, wait a minute or write a different reason.");
      }
      if (checked.amount < 0) {
        const held = await tx.ledgerEntry.aggregate({ where: { personId: person.id, status: "confirmed" }, _sum: { amountOre: true } });
        const balance = held._sum.amountOre ?? 0;
        if (balance + checked.amount < 0) return refuse(`They only have ${Math.max(0, balance)} Ore to take back.`);
      }
      const entry = await tx.ledgerEntry.create({ data: { personId: person.id, amountOre: checked.amount, status: "confirmed", kind: "adjustment", reason: checked.reason, confirmedAt: now } });
      told = { id: person.id, entry: entry.id };
      await recordAudit(tx, { actorId, action: checked.amount > 0 ? "ore.grant" : "ore.deduct", targetType: "person", targetId: person.id, reason: checked.reason, after: { amountOre: checked.amount, entryId: entry.id } });
      return { ok: true as const, message: `${checked.amount > 0 ? `Gave ${checked.amount} Ore to` : `Took ${-checked.amount} Ore from`} ${person.displayName}.` };
  });
  // Pixl tells the person about a manual change; so does LOADOUT, after the change is saved.
  const sent = told as { id: string; entry: string } | null;
  if (result.ok && sent) {
    await tell(sent.id, "team-message", { title: checked.amount > 0 ? `${checked.amount} Ore added to your balance` : `${-checked.amount} Ore taken from your balance`, body: `Reason: ${checked.reason}`, href: "/dashboard/ledger" }, `ore:${sent.entry}`);
  }
  return result;
}

// Undoes a manual change with the opposite entry. Only a change made here (its audit row names the entry) can be undone, once,
// and the same rules hold as for a new change.
export async function undoOreChange(entryId: string, actorId: string, now: Date = new Date()): Promise<Result> {
  let told: { id: string; entry: string; amount: number; reason: string } | null = null;
  const result = await db().$transaction(async (tx) => {
    const entry = await tx.ledgerEntry.findUnique({ where: { id: entryId }, select: { id: true, personId: true, amountOre: true, reason: true, person: { select: { displayName: true } } } });
    if (!entry) return refuse("That entry is gone.");
    if (entry.personId === actorId) return refuse("You can't change your own Ore. Ask another owner.");
    await lockPeople(tx, [entry.personId]);
    const events = await tx.auditEvent.findMany({ where: { targetType: "person", targetId: entry.personId, action: { in: ["ore.grant", "ore.deduct", "ore.undo"] } }, select: { action: true, after: true } });
    const notes = events.map((event) => ({ action: event.action, after: (event.after ?? {}) as { entryId?: string; undoes?: string } }));
    if (!notes.some((note) => note.action !== "ore.undo" && note.after.entryId === entry.id)) return refuse("Only a manual change can be undone.");
    if (notes.some((note) => note.after.undoes === entry.id)) return refuse("That change is already undone.");
    const amount = -entry.amountOre;
    if (amount < 0) {
      const held = await tx.ledgerEntry.aggregate({ where: { personId: entry.personId, status: "confirmed" }, _sum: { amountOre: true } });
      const balance = held._sum.amountOre ?? 0;
      if (balance + amount < 0) return refuse(`They only have ${Math.max(0, balance)} Ore to take back.`);
    }
    const reason = `Undone: ${entry.reason}`.slice(0, ORE_REASON_MAX);
    const reversal = await tx.ledgerEntry.create({ data: { personId: entry.personId, amountOre: amount, status: "confirmed", kind: "adjustment", reason, confirmedAt: now } });
    await recordAudit(tx, { actorId, action: "ore.undo", targetType: "person", targetId: entry.personId, reason, after: { amountOre: amount, entryId: reversal.id, undoes: entry.id } });
    told = { id: entry.personId, entry: reversal.id, amount, reason };
    return { ok: true as const, message: `Undone. ${entry.person.displayName} has ${amount > 0 ? `${amount} Ore back` : `${-amount} Ore less`}.` };
  });
  const sent = told as { id: string; entry: string; amount: number; reason: string } | null;
  if (result.ok && sent) {
    await tell(sent.id, "team-message", { title: sent.amount > 0 ? `${sent.amount} Ore added to your balance` : `${-sent.amount} Ore taken from your balance`, body: `Reason: ${sent.reason}`, href: "/dashboard/ledger" }, `ore:${sent.entry}`);
  }
  return result;
}
