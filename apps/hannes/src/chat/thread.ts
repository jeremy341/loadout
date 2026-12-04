import type { WebClient } from "@slack/web-api";
import { aiPost } from "../ai/client.js";
import { MAX_TOKENS } from "../ai/persona.js";
import { ensureUserName, getDisplayName, resolveUserMentions } from "../memory/users.js";
import { botIdentity } from "../slack/identity.js";
import type { AIMessage } from "../ai/types.js";

// Thread state: what Hannes remembers about the conversation it is inside.
//
// Ported from `pixorpheus/src/chat/thread.ts`. In the original most of this map
// set had **zero call sites** (SPEC §1.6) — the orchestration that used it is not
// in the snapshot. Here every map is wired from src/chat/handler.ts, and the
// invariants that came with them are kept because they each record an incident.

export interface PendingReplyMessage {
  user: string;
  text: string;
  /** Other bots have no user id to look a display name up from, so carry theirs. */
  name?: string;
}

export interface PendingReply {
  messages: PendingReplyMessage[];
  channel: string;
  threadTs?: string;
  userId: string;
  isMention: boolean;
  /** Why Hannes is joining: set by the chime classifier, woven into the trusted block. */
  chimeLine?: string;
  lastMsgTs?: string;
  timer?: ReturnType<typeof setTimeout>;
  /**
   * The "…" message, posted the moment Hannes is addressed rather than after the
   * batch window, so being spoken to feels instant. Resolves to its ts (or
   * undefined if Slack rejected the post); streamedAICall live-edits it.
   */
  placeholder?: Promise<string | undefined>;
}

export interface ThreadMemoryEntry {
  summary: string;
  lastBotReply: string;
  botInvited: boolean;
  recentMsgs: string[];
  at: number;
}

export const THREAD_TTL = 2 * 60 * 60 * 1000;
/** Batch window: messages arriving inside it collapse into one reply. */
export const REPLY_DEBOUNCE_MS = 1200;

export const dmHistory = new Map<string, AIMessage[]>();
export const threadMemory = new Map<string, ThreadMemoryEntry>();
export const activeThreads = new Map<string, number>();
export const pendingReplies = new Map<string, PendingReply>();
export const threadHistory = new Map<string, AIMessage[]>();
export const mutedThreads = new Set<string>();
/** threadKey -> timestamp of the last "thanks" Hannes acknowledged. */
export const lastThanksAt = new Map<string, number>();

export function threadKey(channel: string, ts?: string | null): string {
  return ts ? `${channel}:${ts}` : `${channel}:root`;
}

export function isMuted(key: string): boolean {
  return mutedThreads.has(key);
}

/** `HANNESSTOP` / `HANNESSTART` in a thread flip this. See src/chat/handler.ts. */
export function setMuted(key: string, muted: boolean): void {
  if (muted) mutedThreads.add(key);
  else mutedThreads.delete(key);
}

function prune(map: Map<string, unknown>, ttl = THREAD_TTL): void {
  const cutoff = Date.now() - ttl;
  for (const [k, v] of map) {
    const at = (v as { at?: number })?.at;
    if (typeof at === "number" ? at < cutoff : true) map.delete(k);
  }
}

/**
 * Drop stale thread state. Without this a long-lived process accumulates one
 * entry per thread ever seen, which is a slow memory leak with a nice UI.
 */
export function sweepThreads(): void {
  prune(threadMemory);
  prune(dmHistory);
  prune(threadHistory);
  prune(activeThreads);
  for (const [k, v] of [...lastThanksAt]) if (v < Date.now() - THREAD_TTL) lastThanksAt.delete(k);
}

const sweepTimer = setInterval(sweepThreads, 15 * 60 * 1000);
sweepTimer.unref?.();

export async function maybeUpdateThreadSummary(key: string): Promise<void> {
  const tm = threadMemory.get(key);
  if (!tm || tm.recentMsgs.length < 5) return;
  const msgs = tm.recentMsgs.join("\n");
  tm.recentMsgs = [];
  try {
    const res = await aiPost({
      tier: "utility",
      messages: [
        { role: "system", content: "Summarize this thread in 1-2 sentences. Just the topic and where it got to. No intro, no advice." },
        { role: "user", content: msgs },
      ],
      max_tokens: MAX_TOKENS.threadSummary,
    });
    const summary = res.data.choices?.[0]?.message?.content?.trim();
    if (summary) tm.summary = summary;
  } catch {
    // A failed summary just means the next reply carries more raw history.
  }
}

/**
 * Load the existing thread into model history.
 *
 * The role assignment is the whole point and it encodes a real bug: only
 * Hannes's own posts may become `assistant`. Other bots used to be seeded as
 * Hannes, so it read their messages as things it had said and started standing
 * behind them.
 */
export async function seedThreadHistory(key: string, channel: string, threadTs: string, client: WebClient): Promise<void> {
  if (threadHistory.has(key) && threadHistory.get(key)!.length > 0) return;
  try {
    const data = await client.conversations.replies({ channel, ts: threadTs, limit: 80 });
    const msgs = data.messages || [];
    // Warm display names for anyone unknown, but never block the reply on it:
    // this is a users.info call per unknown participant and it used to sit
    // directly on the critical path between "you asked" and "Hannes starts
    // writing". A miss falls back to the raw id for this reply and populates the
    // cache for the next one.
    void Promise.all([...new Set(msgs.map((m) => m.user).filter(Boolean) as string[])].map((uid) => ensureUserName(uid, client))).catch(() => {});

    const seeded: AIMessage[] = msgs
      .filter((m) => m.text)
      .map((m) => {
        if (m.bot_id === botIdentity.appId || (m.user && m.user === botIdentity.userId)) {
          return { role: "assistant" as const, content: resolveUserMentions(m.text!) };
        }
        if (m.bot_id) {
          const botName = (m as { bot_profile?: { name?: string }; username?: string }).bot_profile?.name ||
            (m as { username?: string }).username ||
            "another bot";
          return { role: "user" as const, content: `[${botName}]: ${resolveUserMentions(m.text!)}` };
        }
        const name = getDisplayName(m.user) || m.user || "someone";
        return { role: "user" as const, content: `[${name}]: ${resolveUserMentions(m.text!)}` };
      });
    if (seeded.length) {
      threadHistory.set(key, seeded);
      threadMemory.set(key, {
        summary: threadMemory.get(key)?.summary ?? "",
        lastBotReply: threadMemory.get(key)?.lastBotReply ?? "",
        botInvited: threadMemory.get(key)?.botInvited ?? false,
        recentMsgs: [],
        at: Date.now(),
      });
    }
  } catch (e) {
    console.warn("[thread] seed failed:", (e as Error).message);
  }
}

export async function seedDMHistory(channel: string, client: WebClient): Promise<void> {
  if (dmHistory.has(channel) && dmHistory.get(channel)!.length) return;
  try {
    const data = await client.conversations.history({ channel, limit: 20 });
    const seeded: AIMessage[] = (data.messages || [])
      .reverse()
      .filter((m) => m.text)
      .map((m) => ({ role: m.bot_id ? ("assistant" as const) : ("user" as const), content: m.text! }));
    if (seeded.length) dmHistory.set(channel, seeded);
  } catch (e) {
    console.warn("[thread] dm seed failed:", (e as Error).message);
  }
}

/** Append one turn to a history map, capped so a very long thread stays bounded. */
export function pushHistory(map: Map<string, AIMessage[]>, key: string, turn: AIMessage, max = 40): void {
  const list = map.get(key) ?? [];
  list.push(turn);
  map.set(key, list.slice(-max));
}

export function noteThreadActivity(key: string): void {
  activeThreads.set(key, Date.now());
  const tm = threadMemory.get(key);
  if (tm) tm.at = Date.now();
}
