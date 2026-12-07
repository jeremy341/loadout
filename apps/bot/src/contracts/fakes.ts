// In-memory fakes for the contracts, so every stream tests against the same behaviour without the real module.
// Test-only: production code never imports this file. Each fake records its calls and can be told to fail.
// API: createFakeModelGate, createForbiddenModelGate,
//      createFakeScreen, createFakeSafeguard, createFakeFilter, passThroughFilter, fakeFilterContext.
import type { PublishedFacts } from "./facts";
import type { ModelDenied, ModelGate, ModelOutcome, ModelRequest } from "./model";
import type { FilterContext, FilterReason, FilterReply, FilterVerdict, Safeguard, SafeguardEvent, Screen, ScreenKind, ScreenResult } from "./safety";

// ---- model ----

export type FakeModelGate = ModelGate & {
  calls: ModelRequest[];
  // Refuse every call with this reason until set back to null.
  deny: ModelDenied | null;
  // What the next calls say: a fixed text, or a function of the request.
  reply: string | ((request: ModelRequest) => string);
  tokens: number;
};

export function createFakeModelGate(opts: { enabled?: boolean; reply?: FakeModelGate["reply"]; deny?: ModelDenied | null; tokens?: number } = {}): FakeModelGate {
  const gate: FakeModelGate = {
    calls: [],
    deny: opts.deny ?? null,
    reply: opts.reply ?? "fake reply",
    tokens: opts.tokens ?? 10,
    enabled: () => opts.enabled ?? true,
    tokensUsedToday: () => gate.calls.length * gate.tokens,
    async call(request): Promise<ModelOutcome> {
      gate.calls.push(request);
      if (gate.deny) return { ok: false, reason: gate.deny };
      const text = typeof gate.reply === "function" ? gate.reply(request) : gate.reply;
      return { ok: true, text, tokens: gate.tokens };
    },
  };
  return gate;
}

// For "must not reach the model" tests (screen hit or no lead): any call throws, so the test fails loudly.
export function createForbiddenModelGate(): ModelGate & { calls: ModelRequest[] } {
  const calls: ModelRequest[] = [];
  return {
    calls,
    enabled: () => true,
    tokensUsedToday: () => 0,
    async call(request) {
      calls.push(request);
      throw new Error("the model gate must not be called here");
    },
  };
}

// ---- safety ----

// A screen that hits when the text contains one of the given phrases. It records how many times it ran, never the text.
export function createFakeScreen(phrases: Record<string, ScreenKind> = {}): Screen & { calls: number } {
  const screen: Screen & { calls: number } = Object.assign(
    (text: string): ScreenResult => {
      screen.calls += 1;
      const lower = text.toLowerCase();
      const found = Object.entries(phrases).find(([phrase]) => lower.includes(phrase.toLowerCase()));
      return found ? { hit: true, kind: found[1] } : { hit: false };
    },
    { calls: 0 },
  );
  return screen;
}

export function createFakeSafeguard(): Safeguard & { events: SafeguardEvent[] } {
  const events: SafeguardEvent[] = [];
  return {
    events,
    async handle(event) {
      events.push(event);
    },
  };
}

// A filter that blocks when the rule returns a reason. With no rule it lets everything through.
export function createFakeFilter(rule: (text: string) => FilterReason | null = () => null): FilterReply & { calls: number } {
  const filter: FilterReply & { calls: number } = Object.assign(
    (text: string): FilterVerdict => {
      filter.calls += 1;
      const reason = rule(text);
      return reason ? { ok: false, reason } : { ok: true, text };
    },
    { calls: 0 },
  );
  return filter;
}

export const passThroughFilter: FilterReply = (text) => ({ ok: true, text });

export function fakeFilterContext(overrides: Partial<FilterContext> = {}): FilterContext {
  return {
    published: { numbers: new Set(), discounts: new Set() },
    retrievedText: "",
    siteBaseUrl: "https://site.test",
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
    ...overrides,
  };
}
