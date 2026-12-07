// Slack bot: the channel tone notes (one row). GET answers { notes, updatedAt }. PUT { notes } replaces them (1 to 1500 characters) and
// answers { ok: true }. DELETE { adminSlackId } clears them (403 unless the admin is in BOT_ADMIN_SLACK_IDS, 503 when that list is empty)
// and writes one audit row.
import { adminRefusal } from "@/lib/platform/bot/admin-gate";
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { clearStyle, getStyle, putStyle } from "@/lib/platform/bot/style-data";
import { parseStyleDelete, parseStylePut } from "@/lib/platform/bot/style";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "style");
  if (denied) return denied;
  try {
    return botJson(rid, await getStyle());
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function PUT(request: Request) {
  const { id: rid, denied } = await botGuard(request, "style");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const notes = parseStylePut(body.value);
  if (!notes.ok) return botInvalid(rid, notes.message);
  try {
    await putStyle(notes.value);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function DELETE(request: Request) {
  const { id: rid, denied } = await botGuard(request, "style");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const admin = parseStyleDelete(body.value);
  if (!admin.ok) return botInvalid(rid, admin.message);
  const refused = adminRefusal(rid, admin.value, process.env.BOT_ADMIN_SLACK_IDS);
  if (refused) return refused;
  try {
    await clearStyle(admin.value);
    return botJson(rid, { ok: true });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
