// Reads the messages a recap covers. Slack's answer is cut down here to what a recap may use: people's messages only (no bots,
// edits, joins or empty text), not the request itself and not other recap requests, oldest first, and at most the most recent
// RECAP_MAX_MESSAGES. One call and no paging loop: a thread longer than one page of replies is read from its first page.
// API: readRecapMessages(client, { request, oldestMs, botName }) -> { messages, more } or null when Slack could not be read.
import { RECAP_MAX_MESSAGES, recapRest, type RecapRequest } from "./command";

export type RawMessage = { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string };
export type RecapRead = { messages: RawMessage[]; more: boolean };
export type ReadSource = { request: RecapRequest; oldestMs: number; botName: string };

export type HistoryClient = {
  conversations: {
    history(args: { channel: string; oldest: string; latest: string; limit: number }): Promise<{ messages?: RawMessage[] }>;
    replies(args: { channel: string; ts: string; oldest: string; limit: number }): Promise<{ messages?: RawMessage[] }>;
  };
};

// One more than the cap, so a full read tells us the window had more messages than we keep.
const HISTORY_LIMIT = RECAP_MAX_MESSAGES + 1;
// Slack's largest page for replies.
const THREAD_LIMIT = 1000;

const isPersonAuthored = (message: RawMessage): boolean => Boolean(message.user) && !message.subtype && !message.bot_id;
const hasText = (message: RawMessage): boolean => (message.text ?? "").trim().length > 0;
const isRecapCommand = (message: RawMessage, source: ReadSource): boolean => message.ts === source.request.ts || recapRest(message.text ?? "", source.botName) !== null;
const isWindowMessage = (message: RawMessage, source: ReadSource): boolean => isPersonAuthored(message) && hasText(message) && !isRecapCommand(message, source);

async function fetchRaw(client: HistoryClient, source: ReadSource): Promise<RawMessage[]> {
  const { request, oldestMs } = source;
  const oldest = (oldestMs / 1000).toFixed(6);
  if (request.threadTs) {
    const page = await client.conversations.replies({ channel: request.channel, ts: request.threadTs, oldest, limit: THREAD_LIMIT });
    return page.messages ?? [];
  }
  // With an end as well as a start, Slack pages back from the end, so a busy window gives its most recent messages.
  const page = await client.conversations.history({ channel: request.channel, oldest, latest: request.ts, limit: HISTORY_LIMIT });
  return page.messages ?? [];
}

// Slack timestamps are fixed width (seconds, a dot, six digits), so comparing them as text is comparing them in time.
const byTime = (a: RawMessage, b: RawMessage): number => a.ts.localeCompare(b.ts);

export async function readRecapMessages(client: HistoryClient, source: ReadSource): Promise<RecapRead | null> {
  let raw: RawMessage[];
  try {
    raw = await fetchRaw(client, source);
  } catch {
    return null;
  }
  const people = raw.filter((message) => isWindowMessage(message, source)).sort(byTime);
  return {
    messages: people.slice(-RECAP_MAX_MESSAGES),
    more: raw.length >= HISTORY_LIMIT || people.length > RECAP_MAX_MESSAGES,
  };
}
