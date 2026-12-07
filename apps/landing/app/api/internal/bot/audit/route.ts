// Slack bot: records one audit row for an action the bot took or refused. POST { actorSlackId, actorKind, action, targetSlackId?, result,
// reason? } answers { ok: true }. Strict: unknown fields, bad ids and long reasons are refused with 400 and nothing is written.
// The row never holds message text (lib/platform/bot/audit.ts). A failed write answers 503 so the bot knows it was not stored.
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { recordBotAudit } from "@/lib/platform/bot/audit-data";
import { parseBotAudit } from "@/lib/platform/bot/audit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "audit");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseBotAudit(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    await recordBotAudit(input.value);
  } catch {
    return botError(rid, 503, "audit_unavailable");
  }
  return botJson(rid, { ok: true });
}
