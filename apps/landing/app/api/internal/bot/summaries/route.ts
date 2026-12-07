// Slack bot: daily channel summaries, bullets only. GET ?channelId=&day=YYYY-MM-DD answers { summary: { bullets, createdAt } | null }.
// PUT { channelId, day, bullets } replaces that day's row (1 to 10 bullets, each 1 to 300 characters) and answers { ok: true }.
// DELETE { adminSlackId, channelId, day? } removes the channel's summaries (one day or all) with one audit row and answers { ok, removed }.
// Only an admin in BOT_ADMIN_SLACK_IDS may delete (403 otherwise, 503 when the list is empty); a refusal deletes nothing.
import { adminRefusal } from "@/lib/platform/bot/admin-gate";
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { deleteSummaries, getSummary, putSummary } from "@/lib/platform/bot/summaries-data";
import { parseSummaryDelete, parseSummaryGet, parseSummaryPut } from "@/lib/platform/bot/summaries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "summaries");
  if (denied) return denied;
  const key = parseSummaryGet(new URL(request.url));
  if (!key.ok) return botInvalid(rid, key.message);
  try {
    return botJson(rid, { summary: await getSummary(key.value.channelId, key.value.day) });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function PUT(request: Request) {
  const { id: rid, denied } = await botGuard(request, "summaries");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseSummaryPut(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    await putSummary(input.value);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function DELETE(request: Request) {
  const { id: rid, denied } = await botGuard(request, "summaries");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseSummaryDelete(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  const refused = adminRefusal(rid, input.value.adminSlackId, process.env.BOT_ADMIN_SLACK_IDS);
  if (refused) return refused;
  try {
    const removed = await deleteSummaries(input.value.adminSlackId, input.value.channelId, input.value.day);
    return botJson(rid, { ok: true, removed });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
