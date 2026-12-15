// Where a message goes: a new question or a thread reply in the help channel, or nowhere.
// API: createDeskRouter(deps) -> route(rawEvent).
import { isOwnMessage, type BotIdentity } from "../../contracts/identity";
import type { Ctx } from "../../types";
import type { DeskFlow } from "./flow";
import { eligible, isPersonSubtype, type MessageLike } from "./rules";

export type DeskRouterDeps = { ctx: Ctx; flow: DeskFlow };

type RawMessage = MessageLike & { channel?: string; ts?: string };
type HelpMessage = { channel: string; ts: string; user: string; text: string; threadTs: string | undefined; raw: RawMessage };

function replyThreadOf(m: RawMessage): string | undefined {
  return m.thread_ts && m.thread_ts !== m.ts ? m.thread_ts : undefined;
}

// Null for anything that is not a person's own new message: no channel or ts, an edit or join, or the bot itself. A message with a
// file (file_share) or a reply sent also to the channel (thread_broadcast) is a person's own message and is kept.
function parseIncoming(m: RawMessage, identity: BotIdentity): HelpMessage | null {
  if (!m.channel || !m.ts) return null;
  if (!isPersonSubtype(m.subtype) || !m.user) return null;
  if (isOwnMessage(m, identity)) return null;
  return { channel: m.channel, ts: m.ts, user: m.user, text: m.text ?? "", threadTs: replyThreadOf(m), raw: m };
}

async function routeQuestion(deps: DeskRouterDeps, m: HelpMessage): Promise<void> {
  if (!eligible(m.raw)) return;
  await deps.flow.handleQuestion({ channel: m.channel, ts: m.ts, user: m.user, text: m.text });
}

async function routeReply(deps: DeskRouterDeps, m: HelpMessage, threadTs: string): Promise<void> {
  await deps.flow.handleThreadMessage({ channel: m.channel, ts: m.ts, thread_ts: threadTs, user: m.user, text: m.text });
}

export function createDeskRouter(deps: DeskRouterDeps): (raw: unknown) => Promise<void> {
  const { ctx } = deps;
  return async (raw) => {
    const m = parseIncoming(raw as RawMessage, { userId: ctx.botUserId, botId: ctx.botId });
    if (!m) return;
    // The rest is for the help channel only.
    if (m.channel !== ctx.config.helpChannelId) return;
    await (m.threadTs ? routeReply(deps, m, m.threadTs) : routeQuestion(deps, m));
  };
}
