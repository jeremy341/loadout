// Team macros: note shortcuts an owner adds for every reviewer. The rules are the personal macros' own (reviewMacros.ts).
import { customReviewMacroError, normalizeCustomReviewMacro, type CustomReviewMacro } from "@/reviewer-dash/lib/reviewMacros";
import { recordAudit } from "./audit";
import { databaseConfigured, db } from "./db";

export type TeamMacro = CustomReviewMacro & { id: string };

export async function listTeamMacros(): Promise<TeamMacro[]> {
  if (!databaseConfigured()) return [];
  return db().teamMacro.findMany({ orderBy: { trigger: "asc" }, select: { id: true, trigger: true, label: true, text: true } });
}

// id "" adds a macro, otherwise the one with that id is changed.
export async function saveTeamMacro(id: string, input: CustomReviewMacro, actorId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const macro = normalizeCustomReviewMacro(input);
  return db().$transaction(async (tx) => {
    const all = await tx.teamMacro.findMany({ select: { id: true, trigger: true, label: true, text: true } });
    const current = all.find((row) => row.id === id);
    if (id && !current) return { ok: false as const, message: "That macro no longer exists." };
    const problem = customReviewMacroError(macro, all, current?.trigger);
    if (problem) return { ok: false as const, message: problem };
    const row = current
      ? await tx.teamMacro.update({ where: { id }, data: macro })
      : await tx.teamMacro.create({ data: { ...macro, createdById: actorId } });
    await recordAudit(tx, { actorId, action: current ? "team_macro.update" : "team_macro.create", targetType: "team_macro", targetId: row.id, reason: "An owner saved a team macro.", after: macro });
    return { ok: true as const };
  });
}

export async function deleteTeamMacro(id: string, actorId: string): Promise<boolean> {
  return db().$transaction(async (tx) => {
    const row = await tx.teamMacro.findUnique({ where: { id } });
    if (!row) return false;
    await tx.teamMacro.delete({ where: { id } });
    await recordAudit(tx, { actorId, action: "team_macro.delete", targetType: "team_macro", targetId: id, reason: "An owner deleted a team macro.", before: { trigger: row.trigger, label: row.label, text: row.text } });
    return true;
  });
}
