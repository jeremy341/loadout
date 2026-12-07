// Slack bot: the help desk ticket totals. Answers { total, open, resolved, asOf }, where asOf is an ISO time taken after the read.
// Counts only: no names and no ticket text. If the read fails the answer is 503 with no numbers, never a partial count.
import { botError, botGuard, botJson } from "@/lib/platform/bot/auth";
import { ticketStats } from "@/lib/platform/bot/tickets-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "tickets-stats");
  if (denied) return denied;
  try {
    return botJson(rid, await ticketStats());
  } catch {
    return botError(rid, 503, "stats_unavailable");
  }
}
