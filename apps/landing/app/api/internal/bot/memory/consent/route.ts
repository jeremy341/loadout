import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { parseConsent } from "@/lib/platform/bot/memory";
import { setConsent } from "@/lib/platform/bot/memory-data";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "memory-consent");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseConsent(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    await setConsent(input.value.slackId, false);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
