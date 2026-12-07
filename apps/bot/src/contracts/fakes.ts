// In-memory fakes for the contracts, so every stream tests against the same behaviour without the real module.
// Test-only: production code never imports this file. Each fake records its calls and can be told to fail.
// API: createFakeModelGate, createForbiddenModelGate, createFakeDocs, createFakeFacts, createFakeFactsProvider,
//      createFakeScreen, createFakeSafeguard, createFakeFilter, passThroughFilter, fakeFilterContext.
import type { DocsHit, DocsPageRef, DocsSection, DocsSource, DocsTable } from "./docs";
import type { Facts, FactEntry, FactsProvider, PublishedFacts } from "./facts";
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

// For "must not reach the model" tests (screen hit, unaddressed chime, no lead): any call throws, so the test fails loudly.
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

// ---- docs ----

export type FakePage = { title: string; sections: { anchor: string; heading: string; text: string }[]; tables?: DocsTable[] };

export type FakeDocs = DocsSource & {
  calls: string[];
  // Replaces or adds a page and changes version(), like a docs edit.
  setPage(path: string, page: FakePage): void;
  removePage(path: string): void;
  // Every call rejects with this error until set back to null.
  failWith: Error | null;
};

const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);

export function createFakeDocs(initial: Record<string, FakePage> = {}): FakeDocs {
  const pages = new Map<string, FakePage>(Object.entries(initial));
  let revision = 1;
  const sectionsOf = (path: string): DocsSection[] => (pages.get(path)?.sections ?? []).map((s) => ({ path, ...s }));

  const enter = (name: string): void => {
    docs.calls.push(name);
    if (docs.failWith) throw docs.failWith;
  };

  const docs: FakeDocs = {
    calls: [],
    failWith: null,
    setPage(path, page) {
      pages.set(path, page);
      revision += 1;
    },
    removePage(path) {
      pages.delete(path);
      revision += 1;
    },
    async version() {
      enter("version");
      return `v${revision}`;
    },
    async pages(): Promise<DocsPageRef[]> {
      enter("pages");
      return [...pages.entries()].map(([path, page]) => ({ path, title: page.title }));
    },
    async pageText(path) {
      enter("pageText");
      const page = pages.get(path);
      return page ? sectionsOf(path).map((s) => `${s.heading}\n${s.text}`).join("\n\n") : null;
    },
    async section(path, anchor) {
      enter("section");
      return sectionsOf(path).find((s) => s.anchor === anchor) ?? null;
    },
    async tables(path) {
      enter("tables");
      return pages.get(path)?.tables ?? [];
    },
    async search(query, limit): Promise<DocsHit[]> {
      enter("search");
      const wanted = new Set(words(query));
      const hits = [...pages.keys()].flatMap(sectionsOf).map((section) => {
        const found = new Set(words(`${section.heading} ${section.text}`));
        return { section, score: [...wanted].filter((w) => found.has(w)).length };
      });
      return hits.filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, Math.max(0, limit));
    },
  };
  return docs;
}

// ---- docs from Markdown ----
// The docs contract test feeds the extractors the Markdown in content/docs, so a fake can be built from those files directly:
// headings split the page into sections (anchor = the heading as a lower-case hyphenated slug, "" before the first heading),
// and pipe tables are read into DocsTable. Section text keeps the Markdown (for example **bold**) exactly as written.

const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/;
const slugOf = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const cellsOf = (line: string): string[] => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isSeparator = (line: string): boolean => /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");

function tablesOf(lines: string[]): DocsTable[] {
  const tables: DocsTable[] = [];
  let current: string[] = [];
  for (const line of [...lines, ""]) {
    if (line.trim().startsWith("|")) {
      current.push(line);
      continue;
    }
    const [header, separator, ...rows] = current;
    current = [];
    if (!header || !separator) continue;
    if (isSeparator(separator)) tables.push({ header: cellsOf(header), rows: rows.map(cellsOf) });
  }
  return tables;
}

function sectionsOf(markdown: string): FakePage["sections"] {
  const sections: FakePage["sections"] = [{ anchor: "", heading: "", text: "" }];
  const bodies: string[][] = [[]];
  for (const line of markdown.split(/\r?\n/)) {
    const heading = HEADING.exec(line)?.[1];
    if (heading === undefined) {
      bodies[bodies.length - 1]?.push(line);
      continue;
    }
    sections.push({ anchor: slugOf(heading), heading, text: "" });
    bodies.push([]);
  }
  return sections.map((s, i) => ({ ...s, text: (bodies[i] ?? []).join("\n").trim() })).filter((s) => s.heading !== "" || s.text !== "");
}

export function createFakeDocsFromMarkdown(files: Record<string, string>): FakeDocs {
  const pages = Object.entries(files).map(([path, markdown]): [string, FakePage] => {
    const title = /^#\s+(.*)$/m.exec(markdown)?.[1]?.trim() ?? path;
    return [path, { title, sections: sectionsOf(markdown), tables: tablesOf(markdown.split(/\r?\n/)) }];
  });
  return createFakeDocs(Object.fromEntries(pages));
}

// ---- facts ----

export function createFakeFacts(entries: Record<string, FactEntry> = {}, opts: { version?: string; missing?: string[]; discounts?: number[] } = {}): Facts {
  const numbers = new Set(Object.values(entries).flatMap((e) => (typeof e.value === "number" ? [e.value] : [])));
  const discounts = new Set(opts.discounts ?? []);
  for (const d of discounts) numbers.add(d);
  const published: PublishedFacts = { numbers, discounts };
  return {
    version: opts.version ?? "v1",
    get: (key) => entries[key],
    missing: () => opts.missing ?? [],
    published: () => published,
  };
}

export type FakeFactsProvider = FactsProvider & { calls: number; set(facts: Facts): void };

export function createFakeFactsProvider(initial: Facts = createFakeFacts()): FakeFactsProvider {
  let current = initial;
  const provider: FakeFactsProvider = {
    calls: 0,
    set(facts) {
      current = facts;
    },
    async current() {
      provider.calls += 1;
      return current;
    },
  };
  return provider;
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
    audience: "addressed",
    published: { numbers: new Set(), discounts: new Set() },
    retrievedText: "",
    siteBaseUrl: "https://site.test",
    knownDocPaths: new Set(),
    allowedUserIds: [],
    allowedChannelIds: [],
    ...overrides,
  };
}
