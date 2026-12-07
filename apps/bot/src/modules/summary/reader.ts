// Reads one channel's messages for a time window, page by page (W2.6). Slack gives the newest page first, and every page is read until the
// window is done or the cap is reached, so a busy day is not cut to its first page. Only people's messages count: no bot messages, edits,
// joins, empty text or summary requests. The result is oldest first. Any failed page makes the whole read fail (null), so a day is never
// summarised from part of its messages without saying so. Top-level messages only: replies in a thread are not read.
// API: readWindow(client, source) -> { messages, capped } | null, RawMessage, HistoryClient.
import { SUMMARY_MAX_MESSAGES, SUMMARY_PAGE_LIMIT, summaryRest } from "./command";

export type RawMessage = { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string };
export type HistoryPage = { messages?: RawMessage[]; response_metadata?: { next_cursor?: string } };
export type HistoryClient = {
  conversations: {
    history(args: { channel: string; oldest: string; latest: string; limit: number; inclusive: boolean; cursor?: string }): Promise<HistoryPage>;
  };
};
export type ReadSource = { channel: string; oldestMs: number; latestMs: number; skipTs?: string; botName: string };
export type WindowRead = { messages: RawMessage[]; capped: boolean };

// Pages are read at most this many times, so a cursor that never ends cannot hold the run. The cap needs about 25 pages.
const MAX_PAGES = 40;

// Slack takes timestamps in seconds with up to six decimals.
const seconds = (ms: number): string => (ms / 1000).toFixed(6);

// Reads newest first, page by page, and stops at the cap. A cursor that is absent or empty ends the window.
async function readPages(client: HistoryClient, source: ReadSource): Promise<{ raw: RawMessage[]; capped: boolean }> {
  const raw: RawMessage[] = [];
  let cursor: string | undefined;
  for (let pages = 0; pages < MAX_PAGES; pages += 1) {
    const page = await client.conversations.history({
      channel: source.channel,
      oldest: seconds(source.oldestMs),
      latest: seconds(source.latestMs),
      limit: SUMMARY_PAGE_LIMIT,
      inclusive: true,
      cursor,
    });
    raw.push(...(page.messages ?? []));
    cursor = page.response_metadata?.next_cursor || undefined;
    if (raw.length >= SUMMARY_MAX_MESSAGES) return { raw: raw.slice(0, SUMMARY_MAX_MESSAGES), capped: cursor !== undefined };
    if (cursor === undefined) return { raw, capped: false };
  }
  throw new Error("summary_pages_exceeded");
}

const isPersonAuthored = (message: RawMessage): boolean => Boolean(message.user) && !message.subtype && !message.bot_id;
const hasText = (message: RawMessage): boolean => (message.text ?? "").trim() !== "";
const isCommand = (message: RawMessage, source: ReadSource): boolean => message.ts === source.skipTs || summaryRest(message.text ?? "", source.botName) !== null;
const isWindowMessage = (message: RawMessage, source: ReadSource): boolean => isPersonAuthored(message) && hasText(message) && !isCommand(message, source);

// Slack timestamps are fixed width (seconds, a dot, six digits), so comparing them as text is comparing them in time.
const byTime = (a: RawMessage, b: RawMessage): number => a.ts.localeCompare(b.ts);

export async function readWindow(client: HistoryClient, source: ReadSource): Promise<WindowRead | null> {
  let read: { raw: RawMessage[]; capped: boolean };
  try {
    read = await readPages(client, source);
  } catch {
    return null;
  }
  const messages = read.raw.filter((message) => isWindowMessage(message, source)).sort(byTime);
  return { messages, capped: read.capped };
}
