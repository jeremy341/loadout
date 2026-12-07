// The channel tone notes (the BotStyleNote table, one row) and the style opt-outs (the BotStyleOptOut table). Server only. The rules
// are in style.ts.
//
// API:
//   getStyle() -> StyleView
//   putStyle(notes)                       replaces the notes
//   clearStyle(adminSlackId)              clears the notes; audited in the same transaction
//   styleOptOuts() -> string[]            Slack ids of the people who have opted out, oldest first
//   hasStyleOptOut(slackId) -> boolean    whether this one person has opted out (one row, for their data export)
//   setStyleOptOut(slackId, optedOut)     opting back in removes the row
import { recordAudit } from "../audit";
import { db } from "../db";
import { STYLE_ROW_ID, styleClearAuditRow, styleView, type StyleView } from "./style";

export async function getStyle(): Promise<StyleView> {
  const row = await db().botStyleNote.findUnique({ where: { id: STYLE_ROW_ID }, select: { notes: true, updatedAt: true } });
  return styleView(row);
}

export async function putStyle(notes: string): Promise<void> {
  await db().botStyleNote.upsert({ where: { id: STYLE_ROW_ID }, update: { notes }, create: { id: STYLE_ROW_ID, notes } });
}

export async function clearStyle(adminSlackId: string): Promise<void> {
  await db().$transaction(async (tx) => {
    await tx.botStyleNote.upsert({ where: { id: STYLE_ROW_ID }, update: { notes: null }, create: { id: STYLE_ROW_ID, notes: null } });
    await recordAudit(tx, styleClearAuditRow(adminSlackId));
  });
}

export async function styleOptOuts(): Promise<string[]> {
  const rows = await db().botStyleOptOut.findMany({ orderBy: { createdAt: "asc" }, select: { slackId: true } });
  return rows.map((row) => row.slackId);
}

export async function hasStyleOptOut(slackId: string): Promise<boolean> {
  const row = await db().botStyleOptOut.findUnique({ where: { slackId }, select: { slackId: true } });
  return row !== null;
}

export async function setStyleOptOut(slackId: string, optedOut: boolean): Promise<void> {
  if (optedOut) {
    await db().botStyleOptOut.upsert({ where: { slackId }, update: {}, create: { slackId } });
    return;
  }
  await db().botStyleOptOut.deleteMany({ where: { slackId } });
}
