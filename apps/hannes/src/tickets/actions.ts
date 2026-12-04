import { app } from "../slack/app.js";
import { db, dbEnabled } from "../db/client.js";
import {
  checkIsHelper,
  createTicket,
  deleteTitlePrompt,
  isTicketAuthor,
  reopenTicket,
  resolveTicket,
  ticketResultText,
} from "./service.js";
import { pendingTickets } from "./state.js";
import { FAQ_URL } from "./service.js";

// Button handlers for the help desk (SPEC §1.5, §2.4).
//
// All five `action_id`s are ported and every one of them re-checks permission server
// side. A button's `value` is attacker-controlled text in a Slack payload: it names the
// ticket, not the relationship between the clicker and that ticket. So `mark_resolved`
// looks the author up again rather than trusting that only they were shown the button —
// which is also what lets the same card be safely copied or re-posted.

interface ActionBody {
  actions?: { value?: string; action_id?: string }[];
  user?: { id?: string };
  channel?: { id?: string };
  message?: { ts?: string };
  trigger_id?: string;
}

function parse(body: unknown): ActionBody {
  return (body ?? {}) as ActionBody;
}

async function ephemeral(client: typeof app.client, b: ActionBody, text: string, thread_ts?: string): Promise<void> {
  const channel = b.channel?.id;
  const user = b.user?.id;
  if (!channel || !user) return;
  try {
    await client.chat.postEphemeral({ channel, user, text, ...(thread_ts ? { thread_ts } : {}) });
  } catch {
    /* a denial notice failing must not change the outcome: the action is already refused */
  }
}

/** Author or helper, with the database read guarded the way Pixl guards it. */
async function loadAuthor(client: typeof app.client, b: ActionBody, msgTs: string): Promise<string | null | "error"> {
  try {
    const { data, error } = await db().from("hannes_tickets").select("opened_by_slack_id").eq("msg_ts", msgTs).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      await ephemeral(client, b, "No ticket found for this message.", msgTs);
      return null;
    }
    return String(data.opened_by_slack_id ?? "");
  } catch {
    // Distinct message from "not found": one is a bad click, the other is our outage, and
    // a helper reading the channel needs to know which.
    await ephemeral(client, b, "Couldn't load that ticket right now — try again in a moment.", msgTs);
    return "error";
  }
}

app.action("mark_resolved", async ({ ack, body, client }) => {
  await ack();
  const b = parse(body);
  const msgTs = b.actions?.[0]?.value ?? "";
  const resolver = b.user?.id ?? "";
  if (!msgTs || !resolver || !dbEnabled()) return;

  const author = await loadAuthor(client, b, msgTs);
  if (author === "error" || author === null) return;
  const isAuthor = author === resolver;
  if (!isAuthor && !(await checkIsHelper(resolver))) {
    await ephemeral(client, b, "Only the person who opened this ticket, or a helper, can resolve it.", msgTs);
    return;
  }
  const result = await resolveTicket(msgTs, resolver, client);
  const text = ticketResultText(result);
  if (text) await ephemeral(client, b, text, msgTs);
});

app.action("reopen_ticket", async ({ ack, body, client }) => {
  await ack();
  const b = parse(body);
  const msgTs = b.actions?.[0]?.value ?? "";
  const reopener = b.user?.id ?? "";
  if (!msgTs || !reopener || !dbEnabled()) return;

  const author = await loadAuthor(client, b, msgTs);
  if (author === "error" || author === null) return;
  const isAuthor = author === reopener;
  if (!isAuthor && !(await checkIsHelper(reopener))) {
    await ephemeral(client, b, "Only the person who opened this ticket, or a helper, can reopen it.", msgTs);
    return;
  }
  const result = await reopenTicket(msgTs, reopener, client);
  const text = ticketResultText(result);
  if (text) await ephemeral(client, b, text, msgTs);
});

/**
 * A URL button: Slack still sends an action for it, so it must be acked or the
 * channel shows a spinner at everyone who taps it.
 */
app.action("view_faq", async ({ ack }) => {
  await ack();
});

app.action("skip_title", async ({ ack, body, client }) => {
  await ack();
  const b = parse(body);
  const msgTs = b.actions?.[0]?.value ?? "";
  const userId = b.user?.id ?? "";
  if (!msgTs || !userId) return;
  if (!(await isTicketAuthor(msgTs, userId))) {
    await ephemeral(client, b, "Only the person who opened the ticket can set or skip its title.", msgTs);
    return;
  }
  await deleteTitlePrompt(msgTs, client, b.message?.ts ?? null);
  const pending = pendingTickets.get(msgTs);
  if (!pending) return;
  await createTicket(pending.event, null, app.client);
});

app.action("open_title_modal", async ({ ack, body, client }) => {
  await ack();
  const b = parse(body);
  const msgTs = b.actions?.[0]?.value ?? "";
  const userId = b.user?.id ?? "";
  if (!msgTs || !userId || !b.trigger_id) return;
  if (!(await isTicketAuthor(msgTs, userId))) {
    await ephemeral(client, b, "Only the person who opened the ticket can set its title.", msgTs);
    return;
  }
  try {
    await client.views.open({
      trigger_id: b.trigger_id,
      view: {
        type: "modal",
        callback_id: "title_modal",
        private_metadata: JSON.stringify({ msgTs, promptTs: b.message?.ts || null }),
        notify_on_close: true,
        title: { type: "plain_text", text: "Ticket title" },
        submit: { type: "plain_text", text: "Set title" },
        close: { type: "plain_text", text: "Skip" },
        blocks: [
          {
            type: "input",
            block_id: "title_block",
            label: { type: "plain_text", text: "Title" },
            element: {
              type: "plain_text_input",
              action_id: "title_input",
              // No reference to another product's account system (SPEC §1.5 change).
              placeholder: { type: "plain_text", text: "e.g. Ore not showing after an approved ship" },
              max_length: 100,
            },
          },
        ],
      },
    });
  } catch (e) {
    console.error("[open_title_modal]", (e as Error).message);
  }
});

/** The FAQ link, kept in one place so the button and the macro cannot drift apart. */
export const HELP_FAQ_URL = FAQ_URL;
/** Re-exported for the ship handlers, which resolve nothing without a helper check. */
export { checkIsHelper };
