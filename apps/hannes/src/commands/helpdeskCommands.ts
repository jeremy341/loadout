import type { Cmd } from "./common.js";
import { cmdName, mentionedUser, requireAdmin, requireHelper, say } from "./common.js";
import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { db, dbEnabled } from "../db/client.js";
import { reopenTicket, resolveTicket, ticketResultText, ticketStats } from "../tickets/service.js";
import { forgetHelperCache, helperIds } from "../slack/access.js";
import { audit } from "../audit.js";
import { stats } from "../stats.js";
import { PROGRAM } from "../config.js";

// Help-desk commands (SPEC §5, §6.6): `/hannes-resolve`, `/hannes-reopen`, `/hannes-helpstats`,
// `/hannes-helpers`, `/hannes-addhelper`, `/hannes-removehelper`.
//
// `/hannes-resolve` and `/hannes-reopen` call the same service functions as the buttons. Those
// functions carry the conditional update (`status = 'open'` in the WHERE clause), which is what
// stops two helpers resolving the same ticket and both posting a confirmation. A command that
// did its own UPDATE would break that guarantee, so none does.
//
// The helpers roster commands are admin-gated and audited on both the allow and the deny path.
// Group membership is the privilege that lets someone accept a ship, so "who can add people to
// it" is the security-relevant question, and the audit log is where that gets answered later.

async function findTicket(msgTsArg: string, channelId: string): Promise<string | null> {
  if (!dbEnabled()) return null;
  const arg = msgTsArg.replace(/[<>*]/g, "").trim();
  if (arg) {
    const { data } = await db().from("hannes_tickets").select("msg_ts").eq("msg_ts", arg).maybeSingle();
    return (data as { msg_ts: string } | null)?.msg_ts ?? null;
  }
  // No argument: the newest open ticket in the channel the command was typed in. That is the
  // thread a helper is almost always standing in. If the command came from somewhere else, this
  // correctly finds nothing rather than guessing across channels.
  const { data } = await db()
    .from("hannes_tickets")
    .select("msg_ts")
    .eq("channel_id", channelId)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { msg_ts: string } | null)?.msg_ts ?? null;
}

export function registerHelpdeskCommands(): void {
  app.command(cmdName("resolve"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "command.resolve"))) return;
    const msgTs = await findTicket(command.text ?? "", command.channel_id);
    if (!msgTs) {
      await say(c, "_I couldn't find an open ticket to resolve here. Pass the thread's message timestamp, or run this inside the help thread._");
      return;
    }
    const result = await resolveTicket(msgTs, command.user_id, client);
    await say(c, ticketResultText(result) ?? `Ticket ${msgTs}: ${result}.`);
  });

  app.command(cmdName("reopen"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "command.reopen"))) return;
    const msgTs = await findTicket(command.text ?? "", command.channel_id);
    if (!msgTs) {
      await say(c, "_I couldn't find that ticket to reopen. Pass the thread's message timestamp._");
      return;
    }
    const result = await reopenTicket(msgTs, command.user_id, client);
    await say(c, ticketResultText(result) ?? `Ticket ${msgTs}: ${result}.`);
  });

  app.command(cmdName("helpstats"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "command.helpstats"))) return;
    const s = await ticketStats();
    if (!s) {
      await say(c, "_The ticket table isn't reachable right now, so there are no counts to show — that's not the same as zero tickets._");
      return;
    }
    // `auto_closed` is separated from `resolved` because the ratio is the number that says
    // whether the inactivity sweep is closing things people still needed help with.
    const autoShare = s.total ? ` (${Math.round((s.auto_closed / s.total) * 100)}% of all tickets closed by nobody)` : "";
    await say(
      c,
      [
        `*Ticket counts*`,
        `• open: ${s.open}`,
        `• resolved by a person: ${s.resolved}`,
        `• auto-closed for inactivity: ${s.auto_closed}${autoShare}`,
        `• total: ${s.total}`,
        runtime.helpChannel ? `• channel: <#${runtime.helpChannel}>` : "",
        ``,
        `*Since this process started*`,
        `• answers from the docs: ${stats.docsAnswers}`,
        `• cache hits: ${stats.docsCacheHits}`,
        `• "the docs don't cover this": ${stats.docsNoAnswer}`,
        `• replies blocked by the output guard: ${stats.filteredReplies}`,
        `• ships submitted / decided: ${stats.shipsSubmitted} / ${stats.shipDecisions}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  });

  app.command(cmdName("helpers"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "command.helpers"))) return;
    const ids = [...(await helperIds())].sort();
    await say(c, ids.length ? `*Helpers* (${ids.length})\n${ids.map((i) => `• <@${i}>`).join("\n")}` : "_Nobody is on the helpers list except the admins._");
  });

  app.command(cmdName("addhelper"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireAdmin(c, "command.addhelper"))) return;
    const userId = mentionedUser(command.text ?? "");
    if (!userId) {
      await say(c, "_Who? Mention them: `/hannes-addhelper @name`._");
      return;
    }
    if (!dbEnabled()) {
      await say(c, "_The helpers roster lives in the database and the database is off, so I can't change it. Set SLACK_ADMIN_USER_IDS for a temporary admin._");
      return;
    }
    // `on conflict do nothing` so adding twice is a no-op rather than an error page, and the
    // row is inserted with the admin who did it, because the roster will be questioned later.
    const { error } = await db().from("hannes_helpers").upsert({ slack_user_id: userId, added_by: command.user_id }, { onConflict: "slack_user_id" });
    forgetHelperCache();
    void audit({ action: "helper.add", slackId: command.user_id, target: userId, result: error ? "error" : "ok" }, true);
    await say(c, error ? `_That didn't work: ${error.message}_` : `<@${userId}> is now a ${PROGRAM.name} helper. They can resolve tickets and review ships.`);
  });

  app.command(cmdName("removehelper"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireAdmin(c, "command.removehelper"))) return;
    const userId = mentionedUser(command.text ?? "");
    if (!userId) {
      await say(c, "_Who? Mention them: `/hannes-removehelper @name`._");
      return;
    }
    if (!dbEnabled()) {
      await say(c, "_The helpers roster lives in the database and the database is off, so there's nothing to remove here._");
      return;
    }
    const { error } = await db().from("hannes_helpers").delete().eq("slack_user_id", userId);
    forgetHelperCache();
    void audit({ action: "helper.remove", slackId: command.user_id, target: userId, result: error ? "error" : "ok" }, true);
    await say(c, error ? `_That didn't work: ${error.message}_` : `<@${userId}> is no longer a helper. Admins keep their access through the env list.`);
  });
}
