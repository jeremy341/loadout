// Storage for review fields (rules in review-fields.ts). Owners change them on Review settings, Fields; every change is audited.
import { recordAudit } from "./audit";
import { db } from "./db";
import { TRACKS } from "./progress";
import { FIELDS_MAX, checkFieldDraft, isFieldKind, type FieldDraft, type ReviewField } from "./review-fields";

type FieldResult = { ok: true; id: string } | { ok: false; message: string; field?: string };

type Row = { id: string; label: string; help: string; kind: string; options: string[]; required: boolean; tracks: string[]; position: number; archivedAt: Date | null };

function fieldOf(row: Row): ReviewField | null {
  if (!isFieldKind(row.kind)) return null;
  return { id: row.id, label: row.label, help: row.help, kind: row.kind, options: row.options, required: row.required, tracks: row.tracks, position: row.position, archived: row.archivedAt !== null };
}

export async function listReviewFields(): Promise<ReviewField[]> {
  const rows = await db().reviewField.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  return rows.flatMap((row) => fieldOf(row) ?? []);
}

function checkDraft(input: Parameters<typeof checkFieldDraft>[0]) {
  return checkFieldDraft(input, TRACKS);
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["$transaction"]>[0]>[0];
const formIsFull = async (tx: Tx): Promise<boolean> => (await tx.reviewField.count({ where: { archivedAt: null } })) >= FIELDS_MAX;

const snapshot = (draft: FieldDraft) => ({ label: draft.label, help: draft.help, kind: draft.kind, options: draft.options, required: draft.required, tracks: draft.tracks });

export async function createReviewField(input: Parameters<typeof checkFieldDraft>[0], actorId: string): Promise<FieldResult> {
  const checked = checkDraft(input);
  if (!checked.ok) return checked;
  return db().$transaction(async (tx) => {
    if (await formIsFull(tx)) return { ok: false as const, message: `Archive a field first: the form takes at most ${FIELDS_MAX}.` };
    const last = await tx.reviewField.aggregate({ _max: { position: true } });
    const row = await tx.reviewField.create({ data: { ...checked.value, position: (last._max.position ?? -1) + 1, createdById: actorId } });
    await recordAudit(tx, { actorId, action: "review_field.create", targetType: "review_field", targetId: row.id, reason: "An owner added a review field.", after: snapshot(checked.value) });
    return { ok: true as const, id: row.id };
  });
}

export async function updateReviewField(id: string, input: Parameters<typeof checkFieldDraft>[0], actorId: string): Promise<FieldResult> {
  const checked = checkDraft(input);
  if (!checked.ok) return checked;
  return db().$transaction(async (tx) => {
    const before = await tx.reviewField.findUnique({ where: { id } });
    if (!before) return { ok: false as const, message: "That field no longer exists." };
    // Old answers keep their own labels on the verdict's audit row, so a change here never rewrites an old review.
    await tx.reviewField.update({ where: { id }, data: checked.value });
    await recordAudit(tx, { actorId, action: "review_field.update", targetType: "review_field", targetId: id, reason: "An owner changed a review field.", before: { label: before.label, help: before.help, kind: before.kind, options: before.options, required: before.required, tracks: before.tracks }, after: snapshot(checked.value) });
    return { ok: true as const, id };
  });
}

export async function setReviewFieldArchived(id: string, archived: boolean, actorId: string, now: Date = new Date()): Promise<FieldResult> {
  return db().$transaction(async (tx) => {
    const row = await tx.reviewField.findUnique({ where: { id } });
    if (!row) return { ok: false as const, message: "That field no longer exists." };
    const restoring = !archived && row.archivedAt !== null;
    if (restoring && (await formIsFull(tx))) return { ok: false as const, message: `Archive another field first: the form takes at most ${FIELDS_MAX}.` };
    await tx.reviewField.update({ where: { id }, data: { archivedAt: archived ? (row.archivedAt ?? now) : null } });
    await recordAudit(tx, { actorId, action: archived ? "review_field.archive" : "review_field.restore", targetType: "review_field", targetId: id, reason: archived ? "An owner archived a review field." : "An owner restored a review field.", after: { label: row.label } });
    return { ok: true as const, id };
  });
}

// Swaps a field with its neighbour among the live fields. The positions are renumbered 0, 1, 2… so gaps and ties never pile up.
export async function moveReviewField(id: string, direction: "up" | "down", actorId: string): Promise<FieldResult> {
  return db().$transaction(async (tx) => {
    const live = await tx.reviewField.findMany({ where: { archivedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, label: true } });
    const index = live.findIndex((row) => row.id === id);
    if (index < 0) return { ok: false as const, message: "That field no longer exists." };
    const other = direction === "up" ? index - 1 : index + 1;
    if (!live[other]) return { ok: true as const, id };
    [live[index], live[other]] = [live[other]!, live[index]!];
    for (const [position, row] of live.entries()) await tx.reviewField.update({ where: { id: row.id }, data: { position } });
    await recordAudit(tx, { actorId, action: "review_field.move", targetType: "review_field", targetId: id, reason: `An owner moved a review field ${direction}.`, after: { order: live.map((row) => row.label) } });
    return { ok: true as const, id };
  });
}
