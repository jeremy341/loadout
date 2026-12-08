// Production DocsSource: bounded public HTTP reads (httpRead.ts), a short sitemap and page cache (pageCache.ts), and fail
// closed to empty values.
import { createHash } from "node:crypto";
import type { DocsSource, DocsSection, DocsTable, DocsPageRef, DocsHit } from "../../contracts/docs";
import type { Logger } from "../../types";
import { createReader } from "./httpRead";
import { createPageCache, type PageCache } from "./pageCache";
import { coverage, stemmedWords, topicTerms } from "./relevance";
import { extractTables } from "./html";
import { extractHtmlSections, htmlToText, parseSitemapLocs, isDocUrl } from "./text";

type Deps = { baseUrl: string; fetch?: typeof fetch; log: Logger; now?: () => number; timeoutMs?: number; maxBytes?: number; refreshMs?: number; failureMs?: number };
type PageSection = { section: DocsSection; stems: Set<string>; headingStems: Set<string> };
type PagesCache = { at: number; expires: number; pages: DocsPageRef[]; version: string };
type SectionCache = Map<string, { html: string; sections: PageSection[] }>;

type Source = {
  base: string;
  origin: string;
  now: () => number;
  refreshMs: number;
  failureMs: number;
  read(url: string): Promise<string | null>;
  cache: PageCache;
  sectionCache: SectionCache;
};

const MAX_PAGES = 200;
const MAX_CACHED_HTML = MAX_PAGES * 2;
const FETCH_BATCH = 4;

async function mapBatches<T, R>(items: readonly T[], operation: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  for (let index = 0; index < items.length; index += FETCH_BATCH) {
    result.push(...await Promise.all(items.slice(index, index + FETCH_BATCH).map(operation)));
  }
  return result;
}

function fingerprint(parts: readonly string[]): string {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part).update("\0");
  return hash.digest("hex").slice(0, 16);
}

function createSource(deps: Deps): Source {
  const base = deps.baseUrl.replace(/\/+$/, "");
  const now = deps.now ?? Date.now;
  const refreshMs = deps.refreshMs ?? 5 * 60_000;
  const failureMs = deps.failureMs ?? 30_000;
  const read = createReader({ fetcher: deps.fetch ?? globalThis.fetch, timeoutMs: deps.timeoutMs ?? 8000, maxBytes: deps.maxBytes ?? 2_000_000, log: deps.log });
  const sectionCache: SectionCache = new Map();
  const cache = createPageCache({ read, now, refreshMs, failureMs, maxPages: MAX_CACHED_HTML, onEvict: (url) => { sectionCache.delete(url); } });
  return { base, origin: new URL(base).origin, now, refreshMs, failureMs, read, cache, sectionCache };
}

async function findPages({ base, origin, read, cache }: Source): Promise<DocsPageRef[]> {
  const sitemap = await read(`${base}/docs/sitemap.xml`) ?? await read(`${base}/sitemap.xml`);
  const urls = sitemap ? parseSitemapLocs(sitemap).map((loc) => (loc.startsWith("/") ? `${origin}${loc}` : loc)).filter((url) => isDocUrl(url, origin)).slice(0, MAX_PAGES) : [];
  const refs = await mapBatches(urls, async (url) => {
    const html = await cache.page(url);
    if (!html) return null;
    return { path: new URL(url).pathname, title: htmlToText(html).title || new URL(url).pathname };
  });
  return refs.filter((item): item is DocsPageRef => item !== null);
}

// The list that follows `previous` once `found` has been fetched.
function nextPagesCache(source: Source, found: DocsPageRef[], previous: PagesCache | null): PagesCache {
  const { origin, now, refreshMs, failureMs, cache } = source;
  // A blip that finds nothing keeps the last good list and retries soon, instead of blanking the Docs for a whole refresh.
  if (!found.length && previous) return { ...previous, expires: now() + failureMs };
  const version = `${found.length}:${fingerprint(found.flatMap((ref) => [ref.path, ref.title, cache.peek(`${origin}${ref.path}`) ?? ""]))}`;
  return { at: now(), expires: now() + (found.length ? refreshMs : failureMs), pages: found, version };
}

function createPageList(source: Source): { pages(): Promise<DocsPageRef[]>; version(): Promise<string> } {
  let current: PagesCache | null = null;
  let inflight: Promise<DocsPageRef[]> | null = null;

  async function load(): Promise<DocsPageRef[]> {
    const found = await findPages(source);
    current = nextPagesCache(source, found, current);
    return current.pages;
  }

  function pages(): Promise<DocsPageRef[]> {
    if (current && source.now() < current.expires) return Promise.resolve(current.pages);
    inflight ??= load().finally(() => { inflight = null; });
    return inflight;
  }

  return { pages, version: async () => { await pages(); return current?.version ?? "0:"; } };
}

async function htmlFor({ origin, cache }: Source, path: string): Promise<string | null> {
  if (!/^\/docs\/[a-z0-9/-]+$/.test(path)) return null;
  return cache.page(`${origin}${path}`);
}

// Sections of a page with their stemmed words, built once per fetched copy of the page.
async function sectionsOf(source: Source, path: string): Promise<PageSection[]> {
  const html = await htmlFor(source, path);
  if (!html) return [];
  const key = `${source.origin}${path}`;
  const hit = source.sectionCache.get(key);
  if (hit && hit.html === html) return hit.sections;
  const sections = extractHtmlSections(html, path).map((item): PageSection => {
    const section = { path, anchor: item.anchor, heading: item.heading, text: item.text };
    return { section, stems: stemmedWords(`${item.heading} ${item.text}`), headingStems: stemmedWords(item.heading) };
  });
  source.sectionCache.set(key, { html, sections });
  return sections;
}

function preFilterHit(item: PageSection, groups: readonly (readonly string[])[]): { hit: DocsHit; matched: number; inHeading: number } {
  const found = coverage(groups, item.stems);
  return { hit: { section: item.section, score: found.matched / found.total }, matched: found.matched, inHeading: coverage(groups, item.headingStems).matched };
}

function rankHits(sections: readonly PageSection[], groups: readonly (readonly string[])[], limit: number): DocsHit[] {
  return sections.map((item) => preFilterHit(item, groups))
    .filter((hit) => hit.matched > 0)
    .sort((a, b) => b.matched - a.matched || b.inHeading - a.inHeading || a.hit.section.text.length - b.hit.section.text.length)
    .slice(0, limit).map((hit) => hit.hit);
}

export function createHttpDocsSource(deps: Deps): DocsSource {
  const source = createSource(deps);
  const { pages, version } = createPageList(source);

  return {
    version,
    pages,
    async pageText(path) { const html = await htmlFor(source, path); return html ? htmlToText(html).text : null; },
    async section(path, anchor) {
      const found = (await sectionsOf(source, path)).find((item) => item.section.anchor === anchor);
      return found ? found.section : null;
    },
    async tables(path): Promise<DocsTable[]> {
      const html = await htmlFor(source, path);
      return html ? extractTables(html) : [];
    },
    // A cheap pre-filter for the ranker: whole words (stemmed, synonyms included), stop words ignored.
    async search(query, limit): Promise<DocsHit[]> {
      const groups = topicTerms(query);
      if (!groups.length) return [];
      const refs = await pages();
      const sections = (await mapBatches(refs, (ref) => sectionsOf(source, ref.path))).flat();
      return rankHits(sections, groups, limit);
    },
  };
}
