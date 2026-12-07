// Slack bot: one person's memory. GET ?slackId=&viewerSlackId=[&reason=] answers { optedIn, facts }. When the viewer is not the person, a
// reason is required and one audit row is written first. DELETE { slackId, id? } removes one
// fact or all of them and answers { ok, removed }. The facts are never written to the audit log.
import { botError, botGuard, botInvalid, botJson, readJson } from "@/lib/platform/bot/auth";
import { forgetFacts, memoryFor, recordMemoryView } from "@/lib/platform/bot/memory-data";
import { parseMemoryDelete, parseMemoryRead, type MemoryRead } from "@/lib/platform/bot/memory";

export const dynamic = "force-dynamic";

// Writes the view audit row for someone else's read. Null means the read may go ahead.
async function auditOtherViewer(rid: string, read: MemoryRead): Promise<Response | null> {
  if (read.viewerSlackId === read.slackId) return null;
  try {
    await recordMemoryView(read.viewerSlackId, read.slackId, read.reason ?? "");
    return null;
  } catch {
    return botError(rid, 503, "audit_unavailable");
  }
}

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "memory");
  if (denied) return denied;
  const read = parseMemoryRead(new URL(request.url));
  if (!read.ok) return botInvalid(rid, read.message);
  const refused = await auditOtherViewer(rid, read.value);
  if (refused) return refused;
  try {
    return botJson(rid, await memoryFor(read.value.slackId));
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}

export async function DELETE(request: Request) {
  const { id: rid, denied } = await botGuard(request, "memory");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body.ok) return botInvalid(rid, body.message);
  const input = parseMemoryDelete(body.value);
  if (!input.ok) return botInvalid(rid, input.message);
  try {
    return botJson(rid, { ok: true, removed: await forgetFacts(input.value.slackId, input.value.id) });
  } catch {
    return botError(rid, 503, "store_unavailable");
  }
}
