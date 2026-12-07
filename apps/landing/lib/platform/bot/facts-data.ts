// The community facts (the BotFact table). Server only. The rules are in facts.ts.
//
// API:
//   listFacts() -> FactView[]                          oldest first
//   addFact(adminSlackId, text) -> AddFactResult       the cap and the insert share one transaction and one lock; audited by id
//   removeFact(adminSlackId, id) -> RemoveFactResult   a missing id is not_found and writes no audit row
import { recordAudit } from "../audit";
import { db } from "../db";
import { factAuditRow, factView, FACTS_MAX, type FactView } from "./facts";

export type AddFactResult = { ok: true; id: string } | { ok: false; code: "facts_full" };
export type RemoveFactResult = { ok: true } | { ok: false; code: "not_found" };

// One lock for every add, so two adds cannot both see 49 facts and both insert. Released when the transaction ends.
const FACTS_LOCK = "bot-facts";

export async function listFacts(): Promise<FactView[]> {
  const rows = await db().botFact.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, text: true, createdAt: true } });
  return rows.map((row) => factView(row));
}

export async function addFact(adminSlackId: string, text: string): Promise<AddFactResult> {
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${FACTS_LOCK}))`;
    const existing = await tx.botFact.count();
    if (existing >= FACTS_MAX) return { ok: false, code: "facts_full" } as const;
    const row = await tx.botFact.create({ data: { text, addedBy: adminSlackId }, select: { id: true } });
    await recordAudit(tx, factAuditRow("add", adminSlackId, row.id));
    return { ok: true, id: row.id } as const;
  });
}

export async function removeFact(adminSlackId: string, id: string): Promise<RemoveFactResult> {
  return db().$transaction(async (tx) => {
    const removed = await tx.botFact.deleteMany({ where: { id } });
    if (removed.count === 0) return { ok: false, code: "not_found" } as const;
    await recordAudit(tx, factAuditRow("remove", adminSlackId, id));
    return { ok: true } as const;
  });
}
