// Bot identity. Slack gives the bot two ids: a user id (event.user, "U...") and a bot id (event.bot_id, "B...").
// They are different values, and an app id ("A...") is a third; comparing a field with the wrong one makes the bot answer itself.
// API: resolveBotIdentity(client) -> { userId, botId } (one auth.test call), isOwnMessage(event, identity) -> boolean.
// Unverified against a live workspace: that auth.test returns bot_id for this token type, and that it equals the bot_id
// on the bot's own message events. When bot_id is missing botId is "", which matches nothing.
export type BotIdentity = { userId: string; botId: string };

type AuthTestClient = { auth: { test(): Promise<{ user_id?: string; bot_id?: string }> } };

export async function resolveBotIdentity(client: AuthTestClient): Promise<BotIdentity> {
  const res = await client.auth.test();
  if (!res.user_id) throw new Error("auth.test returned no user id");
  return { userId: res.user_id, botId: res.bot_id ?? "" };
}

export type MessageIds = { user?: string; bot_id?: string };

const same = (a: string | undefined, b: string): boolean => b !== "" && a === b;

// True for a message the bot itself posted. An empty identity never matches an absent field.
export function isOwnMessage(event: MessageIds, identity: BotIdentity): boolean {
  return same(event.user, identity.userId) || same(event.bot_id, identity.botId);
}
