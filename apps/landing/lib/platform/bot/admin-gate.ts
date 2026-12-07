// The admin check for the bot's admin-only routes (the facts and the channel-summary deletes, and the tone-notes clear). It follows
// the helper list: the admins are the BOT_ADMIN_SLACK_IDS list, an empty list is a server setup error (503), and any other admin id is
// refused (403 forbidden). A refusal is answered before any read or write, so nothing changes. No database; the tests are in
// admin-gate.test.ts.
//
// API:
//   adminRefusal(rid, adminSlackId, rawAdmins) -> Response | null   null when the admin may continue
import { botError } from "./auth";
import { isBotAdmin, parseAdminSlackIds } from "./helpers";

export function adminRefusal(rid: string, adminSlackId: string, rawAdmins: string | undefined): Response | null {
  const admins = parseAdminSlackIds(rawAdmins);
  // An empty list would refuse every admin with the same "forbidden" as a real refusal. Say the server is misconfigured instead.
  if (admins.length === 0) return botError(rid, 503, "admin_list_not_configured");
  if (!isBotAdmin(adminSlackId, admins)) return botError(rid, 403, "forbidden");
  return null;
}
