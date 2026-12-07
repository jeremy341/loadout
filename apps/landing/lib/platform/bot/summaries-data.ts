// The daily channel summaries (the BotChannelSummary table). Server only. The rules are in summaries.ts.
//
// API:
//   getSummary(channelId, day) -> SummaryView | null
//   putSummary(input, now?)                          one row per channel and day; a write replaces the bullets and the creation time
//   deleteSummaries(adminSlackId, channelId, day)    audited in the same transaction; returns how many rows went
//   cleanupBotSummaries(now?) -> number              deletes summaries whose day is 60 days past
import { recordAudit } from "../audit";
import { db } from "../db";
import { dayStart, summaryCutoff, summaryDeleteAuditRow, summaryView, type SummaryPut, type SummaryView } from "./summaries";

export async function getSummary(channelId: string, day: string): Promise<SummaryView | null> {
  const row = await db().botChannelSummary.findUnique({
    where: { channelId_day: { channelId, day: dayStart(day) } },
    select: { bullets: true, createdAt: true },
  });
  return row ? summaryView(row) : null;
}

export async function putSummary(input: SummaryPut, now: Date = new Date()): Promise<void> {
  const day = dayStart(input.day);
  await db().botChannelSummary.upsert({
    where: { channelId_day: { channelId: input.channelId, day } },
    update: { bullets: input.bullets, createdAt: now },
    create: { channelId: input.channelId, day, bullets: input.bullets, createdAt: now },
  });
}

export async function deleteSummaries(adminSlackId: string, channelId: string, day: string | null): Promise<number> {
  return db().$transaction(async (tx) => {
    const where = day ? { channelId, day: dayStart(day) } : { channelId };
    const removed = await tx.botChannelSummary.deleteMany({ where });
    await recordAudit(tx, summaryDeleteAuditRow(adminSlackId, channelId));
    return removed.count;
  });
}

export async function cleanupBotSummaries(now: Date = new Date()): Promise<number> {
  const removed = await db().botChannelSummary.deleteMany({ where: { day: { lte: summaryCutoff(now) } } });
  return removed.count;
}
