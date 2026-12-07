// The single Anthropic caller: the only file that talks to the provider (the gate in gate.ts is its only user).
// API: createAnthropicCaller({ apiKey, fetch?, timers?, timeoutMs?, defaultModel? }) -> (call) => Promise<AnthropicReply>,
//      stripSlackIds(text), ModelError (code is one of the MODEL_ERROR_CODES), DEFAULT_MODEL.
// Privacy: only words go out. Slack mentions (including the label inside a mention), channel links and bare ids in the text are
// replaced before sending, and the body carries no metadata field. A name a person types in a message is ordinary text and is not
// detected. The timeout covers the body read. A body is never logged or put in an error.
export const DEFAULT_MODEL = "claude-haiku-5-5";
export const ANTHROPIC_VERSION = "2023-06-01";
export const API_URL = "https://api.anthropic.com/v1/messages";
export const DEFAULT_TIMEOUT_MS = 20_000;

export const MODEL_ERROR_CODES = ["model_timeout", "model_network", "model_http", "model_bad_response"] as const;
export type ModelErrorCode = (typeof MODEL_ERROR_CODES)[number];

export class ModelError extends Error {
  constructor(public readonly code: ModelErrorCode, public readonly status = 0) {
    super(status > 0 ? `${code}_${status}` : code);
    this.name = "ModelError";
  }
}

export type AnthropicCall = { system: string; prompt: string; maxTokens: number; model?: string };
export type AnthropicReply = { text: string; tokens: number; inputTokens: number; outputTokens: number; truncated: boolean };
export type AnthropicCaller = (call: AnthropicCall) => Promise<AnthropicReply>;

export type Timers = { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

export type AnthropicOptions = { apiKey: string; fetch?: typeof fetch; timers?: Timers; timeoutMs?: number; defaultModel?: string };

// <@U123>, <@U123|name>, <#C123|general>, then a bare id. A bare id must contain a digit, so ordinary capitalised words survive.
const MENTION = /<[@#][^>]*>/g;
const BARE_ID = /\b[CGUWB](?=[A-Z0-9]*\d)[A-Z0-9]{8,20}\b/g;

export function stripSlackIds(text: string): string {
  return text.replace(MENTION, "[someone]").replace(BARE_ID, "[id]");
}

type Sent = { status: number; text: string };

async function exchange(options: AnthropicOptions, body: string): Promise<Sent> {
  const timers = options.timers ?? realTimers;
  const controller = new AbortController();
  const handle = timers.set(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await (options.fetch ?? fetch)(API_URL, {
      method: "POST",
      headers: { "x-api-key": options.apiKey, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json" },
      body,
      signal: controller.signal,
    });
    return { status: res.status, text: await res.text() };
  } catch {
    throw new ModelError(controller.signal.aborted ? "model_timeout" : "model_network");
  } finally {
    timers.clear(handle);
  }
}

type RawReply = {
  content?: { type?: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  stop_reason?: string;
};

function textOf(raw: RawReply): string {
  return (raw.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text ?? "")
    .join("")
    .trim();
}

function parseReply(text: string): AnthropicReply {
  let raw: RawReply;
  try {
    raw = JSON.parse(text) as RawReply;
  } catch {
    throw new ModelError("model_bad_response");
  }
  const inputTokens = raw.usage?.input_tokens ?? 0;
  const outputTokens = raw.usage?.output_tokens ?? 0;
  return { text: textOf(raw), tokens: inputTokens + outputTokens, inputTokens, outputTokens, truncated: raw.stop_reason === "max_tokens" };
}

export function createAnthropicCaller(options: AnthropicOptions): AnthropicCaller {
  return async (call) => {
    const body = JSON.stringify({
      model: call.model ?? options.defaultModel ?? DEFAULT_MODEL,
      max_tokens: call.maxTokens,
      system: stripSlackIds(call.system),
      messages: [{ role: "user", content: stripSlackIds(call.prompt) }],
    });
    const sent = await exchange(options, body);
    if (sent.status < 200 || sent.status >= 300) throw new ModelError("model_http", sent.status);
    return parseReply(sent.text);
  };
}
