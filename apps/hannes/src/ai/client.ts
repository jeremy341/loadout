import type { WebClient } from "@slack/web-api";
import type { AIRequestBody, AIResponse, ModelTier, SlackPostParams } from "./types.js";
import { sanitizeAIOutput } from "./outputFilter.js";
import { BRAND, MODELS, PROVIDER_SORT } from "../config.js";
import { runtime } from "../runtime.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export const NO_CREDITS = "__NO_CREDITS__";
export const RATE_LIMITED = "__RATE_LIMITED__";
/** Distinct from NO_CREDITS so a caller can tell "no key configured" from "out of credit". */
export const AI_DISABLED = "__AI_DISABLED__";

export class AIError extends Error {
  code: typeof NO_CREDITS | typeof RATE_LIMITED | typeof AI_DISABLED;
  constructor(message: string, code: AIError["code"]) {
    super(message);
    this.code = code;
  }
}

export function aiEnabled(): boolean {
  return Boolean(runtime.openrouterKey);
}

function headers(key: string) {
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://loadout.dino.icu",
    "X-Title": BRAND.name,
  };
}

/**
 * One POST to OpenRouter on native fetch. fetch keeps the connection pooled, so
 * only the very first request of the process pays for DNS and the TLS handshake;
 * axios opened a fresh socket every time, which measured as a few hundred ms of
 * pure handshake on every single reply.
 */
async function postOpenRouter(key: string, body: unknown, timeoutMs: number): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: headers(key),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    console.error("[openrouter] network error:", (e as Error).message);
    throw new AIError("transient error", RATE_LIMITED);
  }
  if (res.ok) return res;

  const detail = await res.text().catch(() => "");
  if (res.status === 429) {
    console.warn("[openrouter] rate limited (429) — backing off");
    throw new AIError("rate limited", RATE_LIMITED);
  }
  if (res.status === 402) {
    console.error("[openrouter] no credits (402)");
    throw new AIError("no credits", NO_CREDITS);
  }
  // Length only, never the body: an error payload can echo request content.
  console.error("[openrouter] failed, status", res.status, "body length", detail.length);
  throw new AIError("transient error", RATE_LIMITED);
}

// Tier defaults are overridable by env. SPEC §10 Q5 leaves the exact IDs open
// deliberately — the model landscape moves faster than any spec. The hard
// requirement is only that the ANSWER tier is a strong instruction-follower,
// because the grounding rules in SPEC §5.6 are the load-bearing safety property.
const TIER_FALLBACK: Record<ModelTier, string> = {
  chat: "anthropic/claude-sonnet-4.5",
  answer: "anthropic/claude-sonnet-4.5",
  utility: "openai/gpt-4.1-mini",
};

export function modelFor(tier: ModelTier): string {
  return MODELS[tier] || TIER_FALLBACK[tier];
}

/**
 * `tier` picks the model. Pixl used one model for every call and applied it
 * AFTER spreading the caller's body, so a caller's `model` was always silently
 * overridden; here the tier is explicit at the call site and is never overridden.
 *
 * Routed by latency, not ":nitro". :nitro is exactly equivalent to provider.sort
 * "throughput" — tokens per second once generation is running. Most replies here
 * are short, so the wait is time-to-first-token, which is what "latency"
 * optimizes.
 */
export async function aiCall(body: AIRequestBody, onDelta?: (accumulated: string) => void): Promise<AIResponse> {
  const key = runtime.openrouterKey;
  if (!key) throw new AIError("AI is not configured", AI_DISABLED);

  const { tier = "chat", ...rest } = body;
  const orBody = { provider: { sort: PROVIDER_SORT }, ...rest, model: modelFor(tier) };

  if (!onDelta) {
    const res = await postOpenRouter(key, orBody, 25000);
    const data = (await res.json().catch(() => ({}))) as AIResponse["data"];
    // Length only: the content is generated from minors' messages and can echo
    // them, so it never goes to stdout.
    const content = data?.choices?.[0]?.message?.content;
    console.log("[openrouter] ok — tier:", tier, "content length:", typeof content === "string" ? content.length : 0);
    return { data };
  }

  // Streaming: OpenRouter forwards SSE "data: {...}\n\n" chunks carrying
  // choices[0].delta.content, terminated by "data: [DONE]".
  const res = await postOpenRouter(key, { ...orBody, stream: true }, 45000);
  if (!res.body) throw new AIError("transient error", RATE_LIMITED);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const raw = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 2);
        if (!raw.startsWith("data:")) continue;
        const payload = raw.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const delta = JSON.parse(payload).choices?.[0]?.delta?.content;
          if (delta) {
            full += delta;
            onDelta(full);
          }
        } catch {
          /* malformed chunk: skip it, keep streaming */
        }
      }
    }
  } catch (e) {
    console.error("[openrouter] stream failed:", (e as Error).message);
    throw new AIError("transient error", RATE_LIMITED);
  } finally {
    reader.cancel().catch(() => {});
  }
  console.log("[openrouter] ok (stream) — tier:", tier, "content length:", full.length);
  return { data: { choices: [{ message: { content: full } }] } };
}

export const aiPost = aiCall;
export const aiClassify = aiCall;

/**
 * Applied to the accumulated buffer on EVERY throttled preview, not just the
 * final text, so a live-streaming reply never flashes something it shouldn't: an
 * in-progress <think> block, a not-yet-complete REACT: directive, or the word
 * "skip" from a SKIP protocol.
 */
export function safeDisplayText(raw: string, { stripSkip = false }: { stripSkip?: boolean } = {}): string {
  let t = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const openIdx = t.search(/<think>/i);
  if (openIdx !== -1) t = t.slice(0, openIdx);
  const reactIdx = t.search(/\n\s*REACT\s*:/i);
  if (reactIdx !== -1) t = t.slice(0, reactIdx);
  if (stripSkip) t = t.replace(/^skip\b\s*\n?/i, "");
  return sanitizeAIOutput(t.trim());
}

const STREAM_UPDATE_INTERVAL_MS = 900;

export interface StreamedCallHandle {
  rawContent: string;
  finalize(finalText: string | null | undefined): Promise<void>;
  discard(): Promise<void>;
}

/**
 * Posts a placeholder immediately, then live-edits it as the model streams in,
 * throttled to respect Slack's chat.update rate limit. The caller runs its own
 * leak detection on `rawContent`, then calls finalize(text) or discard().
 *
 * CANNOT be used for ephemeral responses — Slack has no way to edit one after
 * the fact. Every ephemeral path posts a single final message instead.
 */
export async function streamedAICall(
  client: WebClient,
  postParams: SlackPostParams,
  aiBody: AIRequestBody,
  {
    format,
    stripSkip,
    placeholder,
  }: {
    format?: (text: string) => string;
    stripSkip?: boolean;
    /** A placeholder the caller already posted, so the user sees a reaction
     * during slow prep (thread seeding, a search) before the model is called. */
    placeholder?: Promise<string | undefined>;
  } = {},
): Promise<StreamedCallHandle> {
  const fmt = format || ((t: string) => t);
  let ts: string | undefined;
  let lastUpdate = 0;
  let lastShown: string | null = null;
  let latestFull = "";

  /**
   * Every chat.update for this message goes through ONE chain, so Slack receives
   * them in issue order.
   *
   * These used to be fired concurrently and never awaited. Two edits of the same
   * message then raced over the network and a slow preview could land AFTER the
   * final complete reply and silently clobber it — on screen that reads as the
   * bot starting to answer and stopping mid-word, which is exactly what people
   * reported. Chaining costs nothing: the throttle already bounds how many of
   * these exist, and finalize awaits the chain so it always writes last.
   */
  let editChain: Promise<unknown> = Promise.resolve();
  const enqueueEdit = (text: string): Promise<unknown> => {
    editChain = editChain.then(() => client.chat.update({ channel: postParams.channel, ts: ts!, text }).catch(() => {}));
    return editChain;
  };

  const pushUpdate = (full: string, force = false) => {
    if (!ts) return;
    const display = safeDisplayText(full, { stripSkip });
    if (!display || display === lastShown) return;
    const now = Date.now();
    if (!force && now - lastUpdate < STREAM_UPDATE_INTERVAL_MS) return;
    lastUpdate = now;
    lastShown = display;
    enqueueEdit(fmt(display));
  };

  // Post the placeholder and ask the model at the same time, so tokens can be
  // generating while we wait for Slack to confirm the placeholder. Whatever
  // streamed in during that wait is flushed immediately, bypassing the throttle,
  // so it does not sit on screen as "…" for another 900ms for no reason.
  const placeholderPromise = (
    placeholder ?? client.chat.postMessage({ ...postParams, text: fmt("…") }).then((p) => p.ts)
  )
    .then((postedTs) => {
      ts = postedTs;
      if (latestFull) pushUpdate(latestFull, true);
    })
    .catch(() => {
      /* no placeholder — fall back to a single non-streamed post in finalize() */
    });

  const onDelta = (full: string) => {
    latestFull = full;
    pushUpdate(full);
  };

  let res: AIResponse;
  try {
    res = await aiCall(aiBody, onDelta);
  } catch (e) {
    await placeholderPromise;
    if (ts) client.chat.delete({ channel: postParams.channel, ts }).catch(() => {});
    throw e;
  }
  await placeholderPromise;

  const rawContent = res.data.choices?.[0]?.message?.content || "";
  return {
    rawContent,
    async finalize(finalText) {
      const safeText = finalText ? sanitizeAIOutput(finalText) : finalText;
      if (!ts) {
        if (safeText) await client.chat.postMessage({ ...postParams, text: safeText });
        return;
      }
      await editChain; // let every queued preview land before the closing edit
      if (!safeText) {
        await client.chat.delete({ channel: postParams.channel, ts }).catch(() => {});
        return;
      }
      await enqueueEdit(safeText);
    },
    async discard() {
      if (!ts) return;
      await editChain;
      await client.chat.delete({ channel: postParams.channel, ts }).catch(() => {});
    },
  };
}

/** The user-facing message when someone is throttled. Hannes's voice, SPEC §4.3. */
export const RATE_LIMIT_MESSAGE =
  "That's as many as I can answer for a minute. Give it a moment and ask again — the numbers will still be here.";
