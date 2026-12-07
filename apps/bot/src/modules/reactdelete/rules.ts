// Delete a bot message by reaction (spec W1.3): the rule that says which reaction on which message counts. Pure, so it is tested alone.
// API: deleteTarget(event, rules) -> { channel, ts, reactor } or null, with rules = { emoji, helpChannelId, botUserId }.
// The platform only lets the bot delete its own messages, so anything else is null. An empty emoji means the feature is off.
// The bot's own messages are recognised by item_user, which Slack sends for a bot's post; that has not been checked live.
export type ReactionAdded = {
  type?: string;
  user?: string;
  reaction?: string;
  item?: { type?: string; channel?: string; ts?: string };
  item_user?: string;
};

export type DeleteRules = { emoji: string; helpChannelId: string; botUserId: string };
export type DeleteTarget = { channel: string; ts: string; reactor: string };

export function deleteTarget(event: ReactionAdded, rules: DeleteRules): DeleteTarget | null {
  if (!rules.emoji || event.reaction !== rules.emoji) return null;
  const message = botMessageOf(event, rules.botUserId);
  // Tickets live in the help channel. A reaction there must never remove one, whoever adds it. (An empty help id never matches.)
  if (!message || message.channel === rules.helpChannelId) return null;
  return message;
}

// The message the reaction is on, when it is a message the bot posted. Fails closed: an unknown bot id matches nothing.
function botMessageOf(event: ReactionAdded, botUserId: string): DeleteTarget | null {
  const item = event.item;
  if (!item || item.type !== "message") return null;
  if (!item.channel || !item.ts) return null;
  if (!event.user) return null;
  if (botUserId === "" || event.item_user !== botUserId) return null;
  return { channel: item.channel, ts: item.ts, reactor: event.user };
}
