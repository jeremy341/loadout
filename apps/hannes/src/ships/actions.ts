// Bolt wiring for the ship flow: card buttons and the four modals.
//
// Two rules from the ticket module carry over, because they are the ones that matter on a
// staff-only action:
//   * `ack()` first, always. A handler that throws before acking makes Slack retry the same
//     click, and a duplicated accept is a duplicated payout line.
//   * A button's `value` is attacker-controlled, so every handler re-reads the ship,
//     re-checks the actor's role, and lets the conditional update in `store.transition`
//     settle races. Nothing here trusts the card it was clicked on.

import { app } from "../slack/app.js";
import { audit } from "../audit.js";
import { isAdmin, isHelper } from "../slack/access.js";
import { truncate } from "../slack/escape.js";
import { SHIP_FIELDS, type ShipRow } from "./types.js";
import { addEvidence, cardTs, findOpenDraft, getShip, parseShipId, upsertDraft } from "./store.js";
import { openView, shipAcceptModal, shipEvidenceModal, shipSendBackModal, shipSubmitModal } from "./blocks.js";
import { acceptShip, sendShipBack, submitShip, withdrawShip } from "./flow.js";
import { validateShip, type FieldValues } from "./validate.js";

type AnyClient = any;
type AnyBody = any;

// Bolt's `SlackAction` union keeps dialog/view variants, and `trigger_id` plus the error
// response live on only some of them. Pixl handled this with a local `as any` at each use
// site; one alias here keeps that readable instead of repeating a cast nine times.
type HandlerArgs = any;

/** Modals arrive without a reliable `channel`, so an ephemeral needs somewhere to go. */
function ephemeralTarget(body: AnyBody): string | undefined {
  return body?.channel?.id ?? body?.container?.channel_id ?? undefined;
}

async function tell(client: AnyClient, body: AnyBody, user: string, text: string): Promise<void> {
  const channel = ephemeralTarget(body);
  if (!channel) {
    // A modal submitted from a shortcut has no channel at all. The ack already closed the
    // form, so the only honest thing left is a log line and a DM.
    await client.chat.postMessage({ channel: user, text }).catch(() => {});
    console.warn("[ships] no channel for ephemeral, dm'd instead");
    return;
  }
  await client.chat.postEphemeral({ channel, user, text }).catch((e: Error) => console.warn("[ships] ephemeral failed:", e.message));
}

function shipIdFromAction(body: AnyBody): string | null {
  return parseShipId(body?.actions?.[0]?.value ?? "");
}

function shipIdFromView(body: AnyBody): string | null {
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(body?.view?.private_metadata || "{}");
  } catch {
    meta = {};
  }
  return parseShipId(String(meta?.shipId ?? ""));
}

// ─── card buttons ───────────────────────────────────────────────────────────

app.action("ship_accept", async ({ ack, body, client }: HandlerArgs) => {
  await ack();
  const shipId = shipIdFromAction(body);
  const helper = body?.user?.id;
  if (!shipId || !helper) return;
  // The button is rendered in a staffed channel, so a builder can see it. Permission is
  // checked here as well as in `acceptShip`, because the modal must not even open.
  if (!(await isHelper(helper))) {
    void audit({ action: "ships.accept_open", slackId: helper, target: shipId, result: "denied" }, false);
    await tell(client, body, helper, "Only a helper can accept a ship. Ask in the help channel if you think you should be one.");
    return;
  }
  const ship = await getShip(shipId);
  if (!ship) return tell(client, body, helper, `I don't have a ship called ${shipId}.`);
  if (ship.status !== "submitted") {
    return tell(client, body, helper, `${shipId} is ${ship.status}. Only a submitted ship can be accepted, and nothing is ever accepted automatically — you decide.`);
  }
  const err = await openView(client, body.trigger_id, shipAcceptModal(ship));
  if (err) await tell(client, body, helper, err);
});

app.action("ship_sendback", async ({ ack, body, client }: HandlerArgs) => {
  await ack();
  const shipId = shipIdFromAction(body);
  const helper = body?.user?.id;
  if (!shipId || !helper) return;
  if (!(await isHelper(helper))) {
    void audit({ action: "ships.sendback_open", slackId: helper, target: shipId, result: "denied" }, false);
    await tell(client, body, helper, "Only a helper can send a ship back.");
    return;
  }
  const ship = await getShip(shipId);
  if (!ship) return tell(client, body, helper, `I don't have a ship called ${shipId}.`);
  if (ship.status !== "submitted") return tell(client, body, helper, `${shipId} is ${ship.status}, so there's nothing to send back.`);
  const err = await openView(client, body.trigger_id, shipSendBackModal(ship));
  if (err) await tell(client, body, helper, err);
});

app.action("ship_evidence_add", async ({ ack, body, client }: HandlerArgs) => {
  await ack();
  const shipId = shipIdFromAction(body);
  const user = body?.user?.id;
  if (!shipId || !user) return;
  const ship = await getShip(shipId);
  if (!ship) return tell(client, body, user, `I don't have a ship called ${shipId}.`);
  if (ship.status === "withdrawn") return tell(client, body, user, `${shipId} was withdrawn, so there's nothing to attach to.`);
  const err = await openView(client, body.trigger_id, shipEvidenceModal(ship));
  if (err) await tell(client, body, user, err);
});

app.action("ship_submit_now", async ({ ack, body, client }: HandlerArgs) => {
  await ack();
  const shipId = shipIdFromAction(body);
  const user = body?.user?.id;
  if (!shipId || !user) return;
  const res = await submitShip(shipId, user);
  await tell(client, body, user, res.message);
});

app.action("ship_withdraw", async ({ ack, body, client }: HandlerArgs) => {
  await ack();
  const shipId = shipIdFromAction(body);
  const user = body?.user?.id;
  if (!shipId || !user) return;
  const res = await withdrawShip(shipId, user);
  await tell(client, body, user, res.message);
});

// ─── review modals ──────────────────────────────────────────────────────────

app.view("ship_accept_modal", async ({ ack, body, client }: HandlerArgs) => {
  const shipId = shipIdFromView(body);
  const helper = body.user.id;
  const values = body.view.state.values ?? {};
  const approved = values?.ship_approved_block?.ship_approved_hours?.value ?? "";
  const notes = String(values?.ship_dimensions_block?.ship_accept_notes?.value ?? "").trim();

  if (!shipId) {
    await ack({ type: "errors", errors: { ship_approved_block: "That form lost its ship reference. Close it and click Accept again." } });
    return;
  }
  const res = await acceptShip(shipId, helper, approved);
  if (res.op === "invalid") {
    // Keep the modal open: a half-filled staff action must not look like it worked.
    await ack({ type: "errors", errors: { ship_approved_block: res.message } });
    return;
  }
  await ack();
  if (res.op === "ok" && notes && res.ship) await postReviewerNote(res.ship, helper, notes);
  await tell(client, body, helper, res.message);
});

app.view("ship_sendback_modal", async ({ ack, body, client }: HandlerArgs) => {
  const shipId = shipIdFromView(body);
  const helper = body.user.id;
  const values = body.view.state.values ?? {};
  const reason = String(values?.ship_reason_block?.ship_sendback_reason?.value ?? "").trim();
  const quick = values?.ship_quickpick_block?.ship_quickpick?.selected_option?.value ?? "";
  const dimensions: string[] = (values?.ship_dimensions_select_block?.ship_dimensions?.selected_options ?? []).map((o: { value: string }) => o.value);
  // The quick-pick is a shortcut for the named reason, not a substitute for the sentence:
  // it leads, and the builder's own text explains it.
  const full = quick && reason && !reason.toLowerCase().includes(quick.toLowerCase()) ? `${quick}: ${reason}` : reason || quick;

  if (!shipId) {
    await ack({ type: "errors", errors: { ship_reason_block: "That form lost its ship reference. Close it and click Send back again." } });
    return;
  }
  const res = await sendShipBack(shipId, helper, full, dimensions);
  if (res.op === "invalid") {
    await ack({ type: "errors", errors: { ship_reason_block: res.message } });
    return;
  }
  await ack();
  await tell(client, body, helper, res.message);
});

app.view("ship_evidence_modal", async ({ ack, body, client }: HandlerArgs) => {
  const shipId = shipIdFromView(body);
  const user = body.user.id;
  const values = body.view.state.values ?? {};
  const url = String(values?.ship_evidence_url_block?.ship_evidence_url?.value ?? "").trim();
  const label = String(values?.ship_evidence_label_block?.ship_evidence_label?.value ?? "").trim();

  if (!shipId) {
    await ack({ type: "errors", errors: { ship_evidence_url_block: "That form lost its ship reference." } });
    return;
  }
  if (!/^https:\/\/[^\s]+$/i.test(url)) {
    await ack({ type: "errors", errors: { ship_evidence_url_block: "Use a full https:// link a reviewer can open." } });
    return;
  }
  await ack();
  const op = await addEvidence(shipId, user, url, label || "Evidence");
  const ship = await getShip(shipId);
  if (op === "ok" && ship) await postEvidenceNote(ship, url, label, user);
  await tell(client, body, user, op === "ok" ? `Attached to ${shipId}. A reviewer sees it on the card.` : `I couldn't record that link (${op}).`);
});

/** Evidence shows up on the card as a thread reply, so the reviewer sees it in place. */
async function postEvidenceNote(ship: ShipRow, url: string, label: string, user: string): Promise<void> {
  const channel = ship.channel_id;
  const ts = cardTs(ship);
  if (!channel || !ts) return;
  await app.client.chat
    .postMessage({
      channel,
      thread_ts: ts,
      text: `📎 Evidence for ${ship.id} from <@${user}>: ${truncate(label || "link", 120)} — ${url}`,
      unfurl_links: false,
    })
    .catch(() => {});
}

async function postReviewerNote(ship: ShipRow, helper: string, notes: string): Promise<void> {
  const channel = ship.channel_id;
  const ts = cardTs(ship);
  if (!channel || !ts) return;
  await app.client.chat
    .postMessage({ channel, thread_ts: ts, text: `Reviewer note from <@${helper}>: ${truncate(notes, 2500)}`, unfurl_links: false })
    .catch(() => {});
}

// ─── the submission modal ───────────────────────────────────────────────────

/**
 * `/hannes-ship` opens the form. Returns an error string when Slack refused to open it,
 * so the command can tell the builder rather than leave a form that never appeared.
 */
export async function openDraftModal(triggerId: string, client: AnyClient, authorSlackId: string, ship?: ShipRow | null): Promise<string | null> {
  const target = ship ?? (await findOpenDraft(authorSlackId));
  return openView(client, triggerId, shipSubmitModal(target ?? null));
}

app.view("ship_submit_modal", async ({ ack, body, client }: HandlerArgs) => {
  const user = body.user.id;
  const values = readShipValues(body.view.state.values ?? {});
  const validation = validateShip(values);

  if (!validation.ok) {
    // Field errors ride back on the form itself. `validateShip` keys them by column, and
    // the modal's blocks are keyed by block_id, so translate with the same field table.
    const errors: Record<string, string> = {};
    for (const f of SHIP_FIELDS) if (validation.errors[f.key]) errors[f.block_id] = validation.errors[f.key];
    await ack({ type: "errors", errors });
    return;
  }

  const existing = shipIdFromView(body);
  const res = existing
    ? await saveExisting(existing, user, validation.values)
    : await upsertDraft({ authorSlackId: user, values: validation.values });

  if (res.op !== "ok" || !res.row) {
    await ack();
    await tell(client, body, user, `I couldn't save that draft (${res.op}). Your text is still in the form — copy it before you retry.`);
    return;
  }
  await ack();
  await tell(client, body, user, `Draft ${res.row.id} saved. /hannes-submit ${res.row.id} puts it in front of a helper.`);
});

/** An explicit ship id from the form's metadata wins over "my open draft". */
async function saveExisting(shipId: string, authorSlackId: string, values: Partial<ShipRow>): Promise<{ op: string; row?: ShipRow }> {
  const ship = await getShip(shipId);
  if (!ship) return { op: "not_found" };
  if (ship.author_slack_id !== authorSlackId) {
    void audit({ action: "ships.edit", slackId: authorSlackId, target: shipId, result: "denied" }, isAdmin(authorSlackId));
    return { op: "denied" };
  }
  if (ship.status !== "draft" && ship.status !== "sent_back") return { op: "conflict" };
  const { db } = await import("../db/client.js");
  const { data } = await db()
    .from("hannes_ships")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", shipId)
    .eq("status", ship.status)
    .select()
    .single();
  return { op: data ? "ok" : "conflict", row: (data as ShipRow) ?? undefined };
}

/**
 * Flatten Slack's nested modal state to the field table's shape: block id → string, with
 * checkboxes as booleans because that's what `validateShip` expects for that kind.
 */
function readShipValues(values: Record<string, Record<string, AnyBody>>): FieldValues {
  const out: FieldValues = {};
  for (const f of SHIP_FIELDS) {
    const el = values?.[f.block_id]?.[f.action_id];
    if (!el) continue;
    if (f.kind === "checkbox") {
      out[f.block_id] = Array.isArray(el.selected_options) && el.selected_options.length > 0;
      continue;
    }
    if (typeof el.value === "string") out[f.block_id] = el.value;
    else if (el.selected_option?.value) out[f.block_id] = String(el.selected_option.value);
    else if (Array.isArray(el.selected_options)) out[f.block_id] = el.selected_options.map((o: { value: string }) => o.value).join(", ");
  }
  return out;
}
