// Where a message goes: a new question or a thread reply in the help channel, or nowhere.
// The safeguarding screen runs here, before a help-channel message can reach the ticket or the model.
// API: createDeskRouter(deps) -> route(rawEvent).
import { isOwnMessage, type BotIdentity } from "../../contracts/identity";
import type { Safeguard, Screen } from "../../contracts/safety";
import type { Ctx } from "../../types";
import type { DeskFlow } from "./flow";
import { eligible, type MessageLike } from "./rules";

export type DeskRouterDeps = { ctx: Ctx; flow: DeskFlow; screen: Screen; safeguard?: Safeguard };

type RawMessage = MessageLike & { channel?: string; ts?: string };
type HelpMessage = { channel: string; ts: string; user: string; text: string; threadTs: string | undefined; raw: RawMessage };

function replyThreadOf(m: RawMessage): string | undefined {
  return m.thread_ts && m.thread_ts !== m.ts ? m.thread_ts : undefined;
}

// Null for anything that is not a person's own new message: no channel or ts, an edit or join, or the bot itself.
function parseIncoming(m: RawMessage, identity: BotIdentity): HelpMessage | null {
  if (!m.channel || !m.ts) return null;
  if (m.subtype || !m.user) return null;
  if (isOwnMessage(m, identity)) return null;
  return { channel: m.channel, ts: m.ts, user: m.user, text: m.text ?? "", threadTs: replyThreadOf(m), raw: m };
}

// A hit is handled here (private reply and lead alert, by the safeguard) and the message goes no further: no ticket text, no model.
async function screenHit(deps: DeskRouterDeps, m: HelpMessage): Promise<boolean> {
  const result = deps.screen(m.text);
  if (!result.hit) return false;
  await deps.safeguard?.handle({ userId: m.user, channelId: m.channel, messageTs: m.ts, dm: false, kind: result.kind });
  return true;
}

async function routeQuestion(deps: DeskRouterDeps, m: HelpMessage): Promise<void> {
  if (!eligible(m.raw) || (await screenHit(deps, m))) return;
  await deps.flow.handleQuestion({ channel: m.channel, ts: m.ts, user: m.user, text: m.text });
}

// A follow-up in a help thread is where a person is likely to disclose, so replies are screened too. Helpers are not:
// they may quote or ask about exactly the words the screen looks for.
async function routeReply(deps: DeskRouterDeps, m: HelpMessage, threadTs: string): Promise<void> {
  if (!(await deps.ctx.isHelper(m.user)) && (await screenHit(deps, m))) return;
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
