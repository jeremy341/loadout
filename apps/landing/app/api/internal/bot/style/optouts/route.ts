// Slack bot: people who have opted out of style learning. GET answers { slackIds: string[] }. POST { slackId, optedOut } answers { ok: true }.
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { parseOptOut } from "@/lib/platform/bot/style";
import { setStyleOptOut, styleOptOuts } from "@/lib/platform/bot/style-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "style-optouts");
  if (denied) return denied;
  try {
    return botJson(rid, { slackIds: await styleOptOuts() });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "style-optouts");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseOptOut(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    await setStyleOptOut(input.value.slackId, input.value.optedOut);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
