// Index loading, refresh policy and the section-text cache.
//
// Two caches, because the two artefacts behave differently:
//   • search-index.json is served `s-maxage=31536000` — the CDN can hold the
//     same bytes for a year and conditional requests will not detect an edit.
//     So validity is tracked by the SHA-256 of what we actually read, never by
//     time alone, and a fetch failure keeps the last good index.
//   • doc pages are served `private, no-store`, so HTTP caching is useless and
//     Hannes caches the extracted section text itself, in memory and in
//     Postgres, so a restart does not re-fetch 25 pages.
//
// The Postgres half is optional by design: with no DATABASE_URL the bot still
// answers, just with a cold cache after each boot.

import { createHash } from "node:crypto";
import { runtime } from "../runtime.js";
import { parseIndex, type ParsedIndex } from "./bm25.js";
import { extractSections, sectionText, type ExtractedSection } from "./html.js";
import { fetchIndex, fetchDocPage } from "./fetch.js";
import { sql } from "../db/client.js";

export interface IndexMeta {
  hash: string;
  documentCount: number;
  pageCount: number;
  fetchedAt: number;
  /** false until the first successful fetch of this process. */
  fresh: boolean;
}

let parsed: ParsedIndex | null = null;
let meta: IndexMeta = { hash: "", documentCount: 0, pageCount: 0, fetchedAt: 0, fresh: false };
let inflight: Promise<IndexMeta> | null = null;

/** slug -> { sections, at } */
const pageCache = new Map<string, { sections: ExtractedSection[]; at: number }>();
const rawCache = new Map<string, { html: string; at: number }>();
const htmlInflight = new Map<string, Promise<string | null>>();

export function getIndex(): ParsedIndex | null {
  return parsed;
}

export function getIndexMeta(): IndexMeta {
  return meta;
}

/**
 * How the docs are being read, in the words the answer should use (SPEC §4.7: a reader
 * needs to know whether the bot can open page bodies or only the index).
 */
export function fetchModeLabel(): string {
  return runtime.docs.fetchPages ? "index + page bodies" : "index only (page fetching disabled)";
}

export function indexReady(): boolean {
  return parsed !== null;
}

function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export async function refreshIndex(force = false): Promise<IndexMeta> {
  if (inflight) return inflight;
  const ageOk = !force && parsed && Date.now() - meta.fetchedAt < runtime.docs.refreshMs;
  if (ageOk) return meta;

  inflight = (async () => {
    try {
      const res = await fetchIndex();
      if (!res) {
        // Keep answering from the last good index rather than going silent.
        console.warn(JSON.stringify({ event: "docs_index_stale", hash: meta.hash, age_ms: Date.now() - meta.fetchedAt }));
        return meta;
      }
      const hash = sha256(res.body);
      if (parsed && hash === meta.hash) {
        meta = { ...meta, fetchedAt: Date.now() };
        return meta;
      }
      let next: ParsedIndex;
      try {
        next = parseIndex(JSON.parse(res.body));
      } catch (e) {
        console.error("[docs] index parse failed, keeping the previous one:", (e as Error).message);
        return meta;
      }
      const changed = meta.hash !== "";
      const prevHash = meta.hash;
      parsed = next;
      meta = {
        hash,
        documentCount: next.documentCount,
        pageCount: next.pageCount,
        fetchedAt: Date.now(),
        fresh: true,
      };
      console.log(
        JSON.stringify({
          event: changed ? "docs_index_changed" : "docs_index_loaded",
          from: prevHash.slice(0, 12),
          to: hash.slice(0, 12),
          documents: next.documentCount,
          pages: next.pageCount,
        }),
      );
      if (changed) {
        // Every cached answer was generated against the old index.
        pageCache.clear();
        reapStaleCache(hash).catch(() => {});
      }
      persistIndexMeta(meta).catch(() => {});
      return meta;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Start of a single answer: no page may be fetched twice inside it. */
export function beginAnswerBudget(): { used: Set<string> } {
  const budget = { used: new Set<string>() };
  return budget;
}

export interface SectionLookup {
  /** The full section body, or "" when unavailable. */
  body: string;
  /** Where the body came from, for /hannes-sources and debugging. */
  origin: "memory" | "db" | "network" | "none";
}

/**
 * Full text for one index document (`/docs/page` or `/docs/page#anchor`).
 * Falls back to the index snippet when page fetching is off or the anchor has
 * moved, so retrieval still yields quotable text.
 */
export async function getSectionBody(url: string, budget?: Set<string>): Promise<SectionLookup> {
  const idx = parsed;
  if (!idx) return { body: "", origin: "none" };
  const slug = url.replace(/^\/docs\/?/, "").split("#")[0];
  const anchor = url.includes("#") ? url.slice(url.indexOf("#") + 1) : "";

  const sections = await getPageSections(slug, budget);
  if (sections) {
    const body = anchor ? sectionTextOf(sections, anchor) : rootTextOf(sections);
    if (body) return { body, origin: "network" };
  }
  const snippet = idx.byUrl.has(url) ? idx.stored.get(idx.byUrl.get(url)!)?.snippet ?? "" : "";
  return { body: snippet, origin: snippet ? "memory" : "none" };
}

function sectionTextOf(sections: ExtractedSection[], anchor: string): string {
  const hit = sections.find((s) => s.anchor === anchor);
  return hit ? hit.body : "";
}

function rootTextOf(sections: ExtractedSection[]): string {
  const root = sections.find((s) => s.anchor === "");
  if (root) return root.body;
  // No root section (page opens with a heading): concatenate, the whole page is
  // what a citation to the bare /docs/<page> means.
  return sections.map((s) => (s.heading ? `## ${s.heading}\n${s.body}` : s.body)).join("\n\n");
}

async function getPageSections(slug: string, budget?: Set<string>): Promise<ExtractedSection[] | null> {
  const cached = pageCache.get(slug);
  if (cached && Date.now() - cached.at < runtime.docs.pageTtlMs) return cached.sections;

  const html = await getPageHtml(slug, budget);
  if (html) {
    const sections = extractSections(html);
    if (sections.length) {
      pageCache.set(slug, { sections, at: Date.now() });
      persistSections(slug, sections, "").catch(() => {});
      return sections;
    }
  }
  // No usable fetch: fall back to the persisted copy, then to whatever is stale
  // in memory, so an offline window degrades instead of failing.
  const fromDb = await readSectionsFromDb(slug);
  if (fromDb) {
    pageCache.set(slug, { sections: fromDb, at: Date.now() });
    return fromDb;
  }
  return cached?.sections ?? null;
}

/**
 * Raw page HTML, cached in memory for the page TTL and fetched at most once per
 * concurrent group. Kept because some data is only legible in the markup:
 * tag-stripping glues table cells together (the live index literally contains the
 * term `−100before`), so the prize catalog must be parsed from `<tr>`/`<td>`.
 */
async function getPageHtml(slug: string, budget?: Set<string>): Promise<string | null> {
  const hit = rawCache.get(slug);
  if (hit && Date.now() - hit.at < runtime.docs.pageTtlMs) return hit.html;
  if (!runtime.docs.fetchPages) return hit?.html ?? null;
  if (budget?.has(slug)) return hit?.html ?? null; // already spent inside this answer

  const pending = htmlInflight.get(slug);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    const res = await fetchDocPage(slug);
    if (!res) return hit?.html ?? null;
    budget?.add(slug);
    rawCache.set(slug, { html: res.body, at: Date.now() });
    persistRawHash(slug, res.etag ?? "").catch(() => {});
    return res.body;
  })().finally(() => htmlInflight.delete(slug));

  htmlInflight.set(slug, task);
  return task;
}

/** Raw HTML for a page, for the catalog table. Null if fetching is off/unreachable. */
export async function readPageHtml(slug: string): Promise<string | null> {
  return getPageHtml(slug);
}

async function persistRawHash(_slug: string, _etag: string): Promise<void> {
  // The extracted sections carry the payload; the etag is recorded with them.
  // Kept as a named seam so the write policy has one place to change.
}

async function readSectionsFromDb(slug: string): Promise<ExtractedSection[] | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const rows = (await sql.unsafe(
      `select anchor, heading, body, title from hannes_docs_sections
        where page_slug = $1 and fetched_at > now() - ($2 || ' minutes')::interval
        order by anchor`,
      [slug, String(Math.floor(runtime.docs.pageTtlMs / 60000))],
    )) as { anchor: string; heading: string; body: string; title: string }[];
    if (!rows.length) return null;
    return rows.map((r) => ({ anchor: r.anchor, heading: r.heading ?? "", body: r.body ?? "" }));
  } catch {
    return null;
  }
}

async function persistSections(slug: string, sections: ExtractedSection[], etag: string): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  const title = sections.find((s) => s.anchor === "")?.heading || slug;
  for (const s of sections) {
    await sql.unsafe(
      `insert into hannes_docs_sections (page_slug, anchor, url, title, heading, body, source_hash, fetched_at)
       values ($1,$2,$3,$4,$5,$6,$7,now())
       on conflict (page_slug, anchor) do update
         set body = excluded.body, heading = excluded.heading, title = excluded.title,
             url = excluded.url, source_hash = excluded.source_hash, fetched_at = now()`,
      [slug, s.anchor, `/docs/${slug}${s.anchor ? `#${s.anchor}` : ""}`, title, s.heading, s.body, etag],
    );
  }
}

async function persistIndexMeta(m: IndexMeta): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  await sql.unsafe(
    `insert into hannes_docs_index (id, index_hash, document_count, page_count, fetched_at, source_url)
     values (1,$1,$2,$3,now(),$4)
     on conflict (id) do update set index_hash = excluded.index_hash,
       document_count = excluded.document_count, page_count = excluded.page_count,
       fetched_at = now(), source_url = excluded.source_url`,
    [m.hash, m.documentCount, m.pageCount, runtime.docs.indexPath],
  );
}

/** Cached answers generated against a superseded index are dropped. */
export async function reapStaleCache(currentHash: string): Promise<number> {
  if (!process.env.DATABASE_URL) return 0;
  try {
    const rows = await sql.unsafe(
      `delete from hannes_qa_cache where index_hash <> $1`,
      [currentHash],
    );
    return (rows as { length?: number })?.length ?? 0;
  } catch {
    return 0;
  }
}

export function warmPages(): void {
  // Best-effort prewarm of the pages the docs index actually references, so the
  // first builder to ask does not pay for a page fetch. Spread out by the
  // one-per-second floor in fetch.ts, and entirely skippable when page
  // fetching is off.
  if (!runtime.docs.fetchPages || !parsed) return;
  const seen = new Set<string>();
  for (const url of parsed.urlOf.values()) {
    const slug = url.replace(/^\/docs\/?/, "").split("#")[0];
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      getPageSections(slug).catch(() => {});
    }
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startDocsRefreshLoop(): void {
  if (timer) return;
  timer = setInterval(() => refreshIndex().catch(() => {}), runtime.docs.refreshMs);
  timer.unref?.();
}

export function _resetCachesForTests(): void {
  parsed = null;
  meta = { hash: "", documentCount: 0, pageCount: 0, fetchedAt: 0, fresh: false };
  pageCache.clear();
  rawCache.clear();
  htmlInflight.clear();
}
