// Slack bot: community facts (not about people). GET answers { facts: [{ id, text, createdAt }] }, oldest first. POST { adminSlackId, text }
// adds one (409 facts_full at 50). DELETE { adminSlackId, id } removes one (404 not_found). Only an admin in BOT_ADMIN_SLACK_IDS may add or
// remove (403 otherwise, 503 when the list is empty), and a refusal is answered before anything is read or written. Every write is audited
// by fact id, never by text.
import { adminRefusal } from "@/lib/platform/bot/admin-gate";
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { parseFactAdd, parseFactRemove } from "@/lib/platform/bot/facts";
import { addFact, listFacts, removeFact } from "@/lib/platform/bot/facts-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "facts");
  if (denied) return denied;
  try {
    return botJson(rid, { facts: await listFacts() });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "facts");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseFactAdd(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  const refused = adminRefusal(rid, input.value.adminSlackId, process.env.BOT_ADMIN_SLACK_IDS);
  if (refused) return refused;
  try {
    const result = await addFact(input.value.adminSlackId, input.value.text);
    if (!result.ok) return botError(rid, 409, result.code);
    return botJson(rid, { ok: true, id: result.id });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function DELETE(request: Request) {
  const { id: rid, denied } = await botGuard(request, "facts");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseFactRemove(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  const refused = adminRefusal(rid, input.value.adminSlackId, process.env.BOT_ADMIN_SLACK_IDS);
  if (refused) return refused;
  try {
    const result = await removeFact(input.value.adminSlackId, input.value.id);
    if (!result.ok) return botError(rid, 404, result.code);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
