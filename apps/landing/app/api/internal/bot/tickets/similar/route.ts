// Slack bot: the closed ticket most like a question, from the last 60 closed tickets. Answers { ticket: { id, title, url } | null };
// vague matches come back as null. The text is required, up to 4000 characters.
// POST { text } is what the bot sends, so the question text never sits in a URL that a proxy or host could log.
// GET ?text= does the same lookup (kept so an older bot keeps working; it will be removed once the bot sends POST everywhere).
import { botGuard, botInvalid, botJson, queryText, readTextBody } from "@/lib/platform/bot/auth";
import { similar } from "@/lib/platform/bot/tickets-data";
import { TICKET_TEXT_MAX } from "@/lib/platform/bot/tickets";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "tickets-similar");
  if (denied) return denied;
  const text = queryText(new URL(request.url), "text", TICKET_TEXT_MAX);
  if (!text.ok) return botInvalid(rid, text.message);
  return botJson(rid, { ticket: await similar(text.value) });
}

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "tickets-similar");
  if (denied) return denied;
  const body = await readTextBody(request, { field: "text", max: TICKET_TEXT_MAX });
  if (!body.ok) return botInvalid(rid, body.message);
  return botJson(rid, { ticket: await similar(body.value.text) });
}
