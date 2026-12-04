import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { isHelper, isAdmin } from "../slack/access.js";
import { botIdentity } from "../slack/identity.js";
import { audit } from "../audit.js";

// React with :x: (configurable, HANNES_DELETE_EMOJI) on one of Hannes's own
// messages to delete it — except in the help channel.
//
// Ported from `pixorpheus/src/chat/pixlDelete.ts`. Three deliberate changes:
//
// • **Only the bot's own messages.** The original deleted any message in the
//   workspace that a helper reacted to. In a 13–18 workspace that is a
//   moderation tool wearing a convenience feature's clothes, and Hannes has no
//   mandate to erase other people's posts.
// • **The ticket-channel exemption is kept.** Ticket threads are the record a
//   human helper picks up later; letting a reaction erase them destroys the
//   thing the help desk exists to produce.
// • **Every delete is audited**, including the refusal.
//
// The reaction name is a built-in (`x`), not a custom emoji: §1.6 requires
// Hannes to add nothing to the workspace emoji set.

export const DELETE_REACTION = runtime.deleteEmoji;

app.event("reaction_added", async ({ event, client }) => {
  const e = event as {
    reaction?: string;
    user?: string;
    item_user?: string;
    item?: { type?: string; channel?: string; ts?: string };
  };
  if (e.reaction !== DELETE_REACTION) return;
  if (e.item?.type !== "message" || !e.item.channel || !e.item.ts) return;
  if (e.item.channel === runtime.helpChannel) return;
  // Only ever the bot's own message.
  if (e.item_user && e.item_user !== botIdentity.userId) return;

  const reactor = e.user;
  if (!(await isHelper(reactor)) && !isAdmin(reactor)) {
    void audit({ action: "message_delete", slackId: reactor ?? null, target: `${e.item.channel}:${e.item.ts}`, result: "denied" }, false);
    return;
  }
  try {
    await client.chat.delete({ channel: e.item.channel, ts: e.item.ts });
    void audit({ action: "message_delete", slackId: reactor ?? null, target: `${e.item.channel}:${e.item.ts}`, result: "ok" }, isAdmin(reactor));
  } catch (err) {
    const data = (err as { data?: unknown }).data ?? (err as Error).message;
    console.error("[deleteReaction] failed", { channel: e.item.channel, ts: e.item.ts }, data);
    void audit({ action: "message_delete", slackId: reactor ?? null, target: `${e.item.channel}:${e.item.ts}`, result: "error" }, false);
  }
});
