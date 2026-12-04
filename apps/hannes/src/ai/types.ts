import type { WebClient } from "@slack/web-api";

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * A system message sent as content blocks so a cache breakpoint can be attached.
 * Everything before the breakpoint has to be byte-identical between requests or
 * the cache never hits, which is why the per-message situational text lives in a
 * later user turn instead of inside this.
 */
export interface AICachedSystemMessage {
  role: "system";
  content: {
    type: "text";
    text: string;
    cache_control?: { type: "ephemeral" };
  }[];
}

export interface AIRequestBody {
  messages: (AIMessage | AICachedSystemMessage)[];
  max_tokens?: number;
  /** Which of the three Hannes tiers to use. Defaults to "chat". */
  tier?: ModelTier;
  [key: string]: unknown;
}

export type ModelTier = "chat" | "answer" | "utility";

/** Mirrors the OpenRouter chat-completions response shape we actually read. */
export interface AIResponse {
  data: {
    choices?: { message?: { content?: string } }[];
  };
}

export interface SlackPostParams {
  channel: string;
  thread_ts?: string;
  [key: string]: unknown;
}

export interface StreamTarget {
  client: WebClient;
  postParams: SlackPostParams;
  format?: (text: string) => string;
  placeholder?: Promise<string | undefined>;
}

export interface ThreadContext {
  summary?: string;
  lastBotReply?: string;
  botInvited?: boolean;
}

export interface AIReplyResult {
  text: string | null;
  emoji: string | null;
}
