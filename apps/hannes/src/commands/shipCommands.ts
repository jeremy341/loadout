import type { Cmd } from "./common.js";
import { cmdName, say, requireHelper } from "./common.js";
import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { db, dbEnabled } from "../db/client.js";
import { parseShipId } from "../ships/store.js";
import { acceptShip, reviewCheatsheet, sendShipBack } from "../ships/flow.js";
import { openDraftModal } from "../ships/actions.js";
import { shipRef } from "../ships/blocks.js";
import type { ShipRow } from "../ships/types.js";
import { REHEARSAL_LABEL } from "../ships/types.js";
import { truncate } from "../slack/escape.js";

// Ship commands (SPEC §6.5): `/hannes-ship`, `/hannes-myships`, `/hannes-review`,
// `/hannes-accept`, `/hannes-sendback`.
//
// These are a second door into the same functions the buttons use. That is the whole design:
// a command path that re-implemented the status change would drift from the button path and
// produce two different definitions of "accepted". So every transition here calls
// `acceptShip` / `sendShipBack` from `src/ships/flow.ts`, which own the conditional update,
// the decision row and the builder notification.
//
// `/hannes-accept` and `/hannes-sendback` exist because a helper reviewing three ships in a row
// types faster than they click, and because a command's text is a permanent record in the
// channel of who decided what.

const NOT_OPEN = "_Ship intake is not configured on this instance (no ships channel), so there's nothing to submit yet._";

function statusEmoji(s: ShipRow["status"]): string {
  return s === "accepted" ? "✅" : s === "submitted" ? "🔍" : s === "sent_back" ? "↩️" : s === "withdrawn" ? "🚪" : "📝";
}

function oneLine(ship: ShipRow): string {
  const hours = `${ship.claimed_hours ?? "?"}h claimed${ship.approved_hours != null ? ` → ${ship.approved_hours}h approved` : ""}`;
  return `${statusEmoji(ship.status)} *${shipRef(ship)}* ${ship.project_name} _(${ship.version_label})_ — ${ship.status}, ${hours}`;
}

export function registerShipCommands(): void {
  app.command(cmdName("ship"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!runtime.shipsChannel) {
      await say(c, NOT_OPEN);
      return;
    }
    // The modal is the only good way to collect the structured fields §6.5 lists. A trigger_id
    // is required to open one; without it (rare, but it happens on stale clients) we say what
    // is missing instead of silently doing nothing.
    const triggerId = command.trigger_id;
    if (!triggerId) {
      await say(c, "_I couldn't open the form (Slack didn't give me a trigger id). Re-run `/hannes-ship` — if it keeps happening, say `hannes:ship` in the ships channel instead._");
      return;
    }
    const err = await openDraftModal(triggerId, client, command.user_id);
    if (err) await say(c, err);
  });

  app.command(cmdName("myships"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!dbEnabled()) {
      await say(c, "_Ship records are off on this instance._");
      return;
    }
    const status = (command.text ?? "").trim().toLowerCase();
    let q = db()
      .from("hannes_ships")
      .select("*")
      .eq("author_slack_id", command.user_id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) {
      await say(c, `_I couldn't read your ships: ${error.message}_`);
      return;
    }
    const rows = (data as ShipRow[]) ?? [];
    if (!rows.length) {
      await say(c, `You have no ships${status ? ` with status \`${status}\`` : ""}. Start one with \`/hannes-ship\`.\n\n${REHEARSAL_LABEL}`);
      return;
    }
    await say(c, truncate(`*Your ships*${status ? ` (${status})` : ""}\n${rows.map(oneLine).join("\n")}\n\n${REHEARSAL_LABEL}`, 3500));
  });

  app.command(cmdName("review"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    // `requireHelper` replies and audits the denial itself; the caller only stops.
    if (!(await requireHelper(c, "ship.review"))) return;
    if (!dbEnabled()) {
      await say(c, "_Ship records are off on this instance._");
      return;
    }
    const status = (command.text ?? "").trim().toLowerCase() || "submitted";
    const { data, error } = await db()
      .from("hannes_ships")
      .select("*")
      .eq("status", status)
      .order("submitted_at", { ascending: true })
      .limit(25);
    if (error) {
      await say(c, `_I couldn't read the queue: ${error.message}_`);
      return;
    }
    const rows = (data as ShipRow[]) ?? [];
    const queue = rows.length
      ? truncate(rows.map((r) => `${oneLine(r)}\n   <${runtime.shipsChannel ? `https://slack.com/archives/${runtime.shipsChannel}` : ""}|open> · \`/hannes-accept ${r.id} <hours>\` · \`/hannes-sendback ${r.id} <reason>\``).join("\n\n"), 3000)
      : `_Nothing waiting with status \`${status}\`._`;
    await say(c, truncate(`*Review queue* (${status})\n${queue}\n\n*Cheatsheet*\n${reviewCheatsheet().join("\n")}\n\n${REHEARSAL_LABEL}`, 3500));
  });

  app.command(cmdName("accept"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "ship.accept"))) return;
    const raw = (command.text ?? "").trim();
    // The id is always the first token; everything after it is the approved-hours figure,
    // which the reviewer must type deliberately — there is no default, because a blank accept
    // would silently approve the builder's own claim.
    const m = /^((?:S-?)?\d+)\s+(\d+(?:\.\d+)?)$/i.exec(raw);
    if (!m) {
      await say(c, "_Format:_ `/hannes-accept S-0007 24` — the ship id and the hours you are approving. Approved hours are never defaulted to the claimed figure._");
      return;
    }
    const id = parseShipId(m[1]);
    if (!id) {
      await say(c, "_That isn't a ship id._ Try `/hannes-accept S-0007 24`.");
      return;
    }
    const res = await acceptShip(id, command.user_id, m[2], client);
    await say(c, res.message);
    if (runtime.shipsChannel) {
      await app.client.chat.postMessage({ channel: runtime.shipsChannel, text: `${id} accepted by <@${command.user_id}> via the \`/hannes-accept\` command. ${res.message}` }).catch(() => {});
    }
  });

  app.command(cmdName("sendback"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "ship.send_back"))) return;
    const raw = (command.text ?? "").trim();
    const m = /^((?:S-?)?\d+)\s+(.+)$/is.exec(raw);
    if (!m) {
      await say(c, "_Format:_ `/hannes-sendback S-0007 <reason>` — the reason is required, and it has to be a sentence a builder can act on. A bare dimension word isn't one._");
      return;
    }
    const id = parseShipId(m[1]);
    if (!id) {
      await say(c, "_That isn't a ship id._ Try `/hannes-sendback S-0007 The journal shows no time on the splitter, so the claim can't be checked.`.");
      return;
    }
    const res = await sendShipBack(id, command.user_id, m[2], [], client);
    await say(c, res.message);
  });
}
