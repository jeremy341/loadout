// The model gate contract (ctx.ai). Every model call in the bot goes through one ModelGate; no module calls the provider itself.
// Lanes say which feature is asking, so limits can differ per feature.
// A call never throws: it resolves to { ok: false, reason } and the caller stays silent or says one neutral line.
// Privacy: userId and channelId are limiter keys only. The gate never puts them in the request, and it redacts Slack ids
// found inside system or prompt text before anything leaves the process.
// recap is the channel recap (W2.5): one request for a summary of recent messages, limited per channel and per person.
// style is the tone-notes run (W2.4): one request every few hours while training is on, limited across the lane only.
// summary is the daily channel summary (W2.6): one request per part of a day, plus one merge, limited across the lane only.
// chat is a conversation reply (when named, @-mentioned, written to directly, or joining in); chime is the short yes-or-no call that
// decides whether to join a conversation uninvited; memory notes harmless facts about the person the bot just answered. funfact is
// one /loadout-funfact reply; roast and slang are the /loadout-roast and /loadout-urban replies; search decides on, and words, a web
// search before a direct-message reply.
export const MODEL_LANES = ["desk", "ask", "docs", "advise", "recap", "style", "summary", "chat", "chime", "memory", "funfact", "roast", "slang", "search"] as const;
export type ModelLane = (typeof MODEL_LANES)[number];

export type ModelRequest = {
  lane: ModelLane;
  // Who asked and where: used only to rate limit. Required so a call without a rate limit key cannot be written by mistake.
  userId: string;
  channelId: string;
  system: string;
  prompt: string;
  maxTokens: number;
  // Overrides the default model for this call.
  model?: string;
};

// Why a call did not happen. "error" covers a timeout, a provider failure or an unreadable answer. "too_large" means the
// system and prompt together are over the gate's input ceiling; callers cap a person's text well before that.
export type ModelDenied = "disabled" | "too_large" | "budget" | "user_limit" | "channel_limit" | "lane_limit" | "error";

export type ModelOutcome = { ok: true; text: string; tokens: number } | { ok: false; reason: ModelDenied };

export interface ModelGate {
  // False when no API key is configured. Lets a caller pick its no-model fallback early.
  enabled(): boolean;
  call(request: ModelRequest): Promise<ModelOutcome>;
  tokensUsedToday(): number;
}

// Function form, for modules that take the gate's call as an injected option.
export type CallModel = ModelGate["call"];
