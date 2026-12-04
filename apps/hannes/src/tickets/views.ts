import { app } from "../slack/app.js";
import { db, dbEnabled } from "../db/client.js";
import { createTicket, deleteTitlePrompt } from "./service.js";
import { pendingTickets } from "./state.js";

// The `title_modal` view (SPEC §1.5, KEEP).
//
// `private_metadata` carries `{msgTs, promptTs}` rather than a bare ts, because closing
// the modal must delete the prompt message too — and after a restart the in-memory
// `titlePrompts` map may not have it, so the timestamp captured when the modal was opened
// is the reliable copy.

interface TitleMeta {
  msgTs: string;
  promptTs: string | null;
}

function parseTitleModalMeta(raw: string): TitleMeta {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.msgTs === "string") {
      return { msgTs: parsed.msgTs, promptTs: parsed.promptTs || null };
    }
  } catch {
    /* older payloads were the bare msg_ts string */
  }
  return { msgTs: raw, promptTs: null };
}

app.view("title_modal", async ({ ack, view, client }) => {
  await ack();
  const { msgTs, promptTs } = parseTitleModalMeta(view.private_metadata ?? "");
  const title = view.state?.values?.title_block?.title_input?.value?.trim() || null;
  await deleteTitlePrompt(msgTs, client, promptTs);
  const pending = pendingTickets.get(msgTs);
  // No pending entry means the 3-minute window already fired and created the row. Setting
  // a title after that updates the row rather than re-creating it.
  if (!pending) {
    await applyLateTitle(msgTs, title);
    return;
  }
  await createTicket(pending.event, title, client);
});

/** A title submitted after the timeout: write it to the existing row, if there is one. */
async function applyLateTitle(msgTs: string, title: string | null): Promise<void> {
  if (!title || !msgTs || !dbEnabled()) return;
  await db()
    .from("hannes_tickets")
    .update({ title: title.slice(0, 100) })
    .eq("msg_ts", msgTs)
    .ignore("late title");
}

app.view({ callback_id: "title_modal", type: "view_closed" }, async ({ ack, view }) => {
  await ack();
  const { msgTs, promptTs } = parseTitleModalMeta(view.private_metadata ?? "");
  // Closing without submitting is the same as skipping: the ticket still needs to exist,
  // or the thread has a prompt that never resolves into a row.
  await deleteTitlePrompt(msgTs, app.client, promptTs);
  const pending = pendingTickets.get(msgTs);
  if (!pending) return;
  await createTicket(pending.event, null, app.client);
});
