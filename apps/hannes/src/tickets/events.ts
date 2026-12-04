import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { SILENCED_CHANNELS } from "../config.js";
import { botIdentity } from "../slack/identity.js";
import { handleMessageInThread, handleNewQuestion } from "./service.js";
import type { PendingTicketEvent } from "./types.js";

// Help-channel event filter (SPEC §1.5, REWORK).
//
// FILTER ORDER IS LOAD-BEARING, and it is the order Pixl shipped:
//   silenced channel → not the help channel → our own bot message → subtype allowlist
// The self-check comes before anything that reads the text, so Hannes can never react to
// its own post; `botIdentity.appId` is resolved from `auth.test` at boot rather than
// compared to a hardcoded bot ID.
//
// The subtype allowlist is the interesting one. Slack sends a `message` event for edits
// (`message_changed`) and deletes (`message_deleted`) too; without this filter every edit
// of a help-channel message would open a new ticket. Pixl allowed exactly three subtypes
// and those are kept: a file shared in the channel IS a question, `/me` is a comment on
// one, and `thread_broadcast` is a reply that deserves to touch `last_msg_at`.

const ALLOWED_SUBTYPES = ["file_share", "me_message", "thread_broadcast"];

app.event("message", async ({ event, client }) => {
  // Doubly cast: Bolt's union for a `message` event is wider than what the ticket
  // service needs, and every field it reads below is checked for presence.
  const e = event as unknown as PendingTicketEvent;
  if (!e.channel) return;
  if (SILENCED_CHANNELS.has(e.channel)) return;
  // Config-driven: `HANNES_HELP_CHANNEL`, and no ticket tracking at all when unset.
  if (!runtime.helpChannel || e.channel !== runtime.helpChannel) return;
  if (e.bot_id && e.bot_id === botIdentity.appId) return;
  if (e.subtype && !ALLOWED_SUBTYPES.includes(e.subtype)) return;
  if (!e.user) return;

  try {
    if (e.thread_ts) {
      await handleMessageInThread(e, client);
    } else {
      await handleNewQuestion(e, client);
    }
  } catch (err) {
    // Never let a ticket error bubble into Bolt's global handler: the message was seen,
    // and a half-processed ticket is better than a crash loop on a redelivered event.
    console.error("[tickets] event failed:", (err as Error).message);
  }
});
