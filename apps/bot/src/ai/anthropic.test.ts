import { describe, expect, test } from "bun:test";
import { API_URL, DEFAULT_MODEL, ModelError, createAnthropicCaller, stripSlackIds, type Timers } from "./anthropic";

type Seen = { url: string; headers: Record<string, string>; body: Record<string, unknown>; raw: string };

function okFetch(reply: unknown, seen: Seen[] = [], status = 200): typeof fetch {
  return (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    seen.push({ url, headers: init.headers, body: JSON.parse(init.body) as Record<string, unknown>, raw: init.body });
    return new Response(JSON.stringify(reply), { status });
  }) as unknown as typeof fetch;
}

const GOOD = { content: [{ type: "text", text: " hello " }, { type: "tool_use" }, { type: "text", text: "there" }], usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn" };

describe("createAnthropicCaller", () => {
  test("posts to the messages API and returns text and usage", async () => {
    const seen: Seen[] = [];
    const call = createAnthropicCaller({ apiKey: "key-1", fetch: okFetch(GOOD, seen) });
    const reply = await call({ system: "sys", prompt: "hi", maxTokens: 100 });
    expect(reply).toEqual({ text: "hello there", tokens: 15, inputTokens: 10, outputTokens: 5, truncated: false });
    expect(seen[0]?.url).toBe(API_URL);
    expect(seen[0]?.headers["x-api-key"]).toBe("key-1");
    expect(seen[0]?.body.model).toBe(DEFAULT_MODEL);
    expect(seen[0]?.body.max_tokens).toBe(100);
  });

  test("a call can override the model, and a truncated answer is flagged", async () => {
    const seen: Seen[] = [];
    const call = createAnthropicCaller({ apiKey: "k", fetch: okFetch({ ...GOOD, stop_reason: "max_tokens" }, seen), defaultModel: "default-model" });
    expect((await call({ system: "s", prompt: "p", maxTokens: 5 })).truncated).toBe(true);
    await call({ system: "s", prompt: "p", maxTokens: 5, model: "other-model" });
    expect(seen[0]?.body.model).toBe("default-model");
    expect(seen[1]?.body.model).toBe("other-model");
  });

  test("the request body carries no Slack id or mention, in the system text or the transcript", async () => {
    const seen: Seen[] = [];
    const call = createAnthropicCaller({ apiKey: "k", fetch: okFetch(GOOD, seen) });
    await call({
      system: "You are in <#C0123456789|help>. Bot is <@U0BOT123456>.",
      prompt: "Person: <@U0ASKER1234> asked <@U0OTHER5678|jo> in C0123456789 whether W0123456789 can post.\nPerson: hello there",
      maxTokens: 50,
    });
    const raw = seen[0]?.raw ?? "";
    expect(raw).not.toMatch(/<[@#]/);
    expect(raw).not.toMatch(/\b[CGUWB]0[A-Z0-9]{8,}\b/);
    expect(raw).toContain("hello there");
    expect(Object.keys(seen[0]?.body ?? {}).sort()).toEqual(["max_tokens", "messages", "model", "system"]);
  });

  test("an http error becomes ModelError model_http and never echoes the body", async () => {
    const call = createAnthropicCaller({ apiKey: "k", fetch: okFetch({ error: "secret detail" }, [], 529) });
    const err = await call({ system: "s", prompt: "p", maxTokens: 5 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect((err as ModelError).code).toBe("model_http");
    expect((err as ModelError).message).toBe("model_http_529");
  });

  test("an unreadable answer is model_bad_response", async () => {
    const fetchImpl = (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    const err = await createAnthropicCaller({ apiKey: "k", fetch: fetchImpl })({ system: "s", prompt: "p", maxTokens: 5 }).catch((e: unknown) => e);
    expect((err as ModelError).code).toBe("model_bad_response");
  });

  test("a network failure is model_network", async () => {
    const fetchImpl = (async () => {
      throw new Error("boom");
    }) as unknown as typeof fetch;
    const err = await createAnthropicCaller({ apiKey: "k", fetch: fetchImpl })({ system: "s", prompt: "p", maxTokens: 5 }).catch((e: unknown) => e);
    expect((err as ModelError).code).toBe("model_network");
  });

  test("the timeout aborts a hanging request and covers the body read", async () => {
    let fire: () => void = () => {};
    const timers: Timers = { set: (fn) => ((fire = fn), 1), clear: () => {} };
    const hangingBody = (async (_url: string, init: { signal: AbortSignal }) => {
      // The headers arrive, the body never does until the request is aborted.
      return {
        status: 200,
        text: () => new Promise<string>((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const pending = createAnthropicCaller({ apiKey: "k", fetch: hangingBody, timers })({ system: "s", prompt: "p", maxTokens: 5 }).catch((e: unknown) => e);
    await Promise.resolve();
    await Promise.resolve();
    fire();
    expect(((await pending) as ModelError).code).toBe("model_timeout");
  });
});

describe("stripSlackIds", () => {
  test("replaces mentions, channel links and bare ids", () => {
    expect(stripSlackIds("hi <@U0123456789> and <#C0123456789|help> and U0123456789")).toBe("hi [someone] and [someone] and [id]");
  });

  test("leaves ordinary words, numbers and Ore amounts alone", () => {
    const text = "CONVERSION of 455 Ore at LV.15, UNIVERSITY, ESP32 kit, 20250101";
    expect(stripSlackIds(text)).toBe(text);
  });
});
