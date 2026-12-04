// Polite HTTP for the docs corpus.
//
// `loadout.dino.icu/robots.txt` used to be `User-Agent: * / Disallow: /`. That was an indexing
// switch, not a reading ban: every page already carries `noindex, nofollow` while the site is
// pre-launch, so the file was only keeping readers away from the Docs the site publishes on
// purpose — including `docs/search-index.json`, which is a machine-readable artefact for them.
// jeremy341/loadout pull request #188, merged 2026-12-04, adds `Allow: /docs/` and
// `Allow: /docs/search-index.json` while `Disallow: /` stands for everything else. Production
// serves the old file until its next deploy, and `npm run docs:probe` reports which one is live.
//
// The posture below is the same either way, because it is not a licence: always identify
// ourselves, fetch the index on a slow timer, fetch only the pages a specific answer needs, at
// most one per second, and cache hard. The landing page is still disallowed, so `fetchLanding`
// stays off the answer path and is only ever run by hand.

import { BRAND } from "../config.js";
import { runtime } from "../runtime.js";

const TIMEOUT_MS = 8000;
/** Global floor between doc-page fetches. */
const MIN_PAGE_GAP_MS = 1000;

let lastPageAt = 0;
const gaps: Promise<void>[] = [];

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function pageThrottle(): Promise<void> {
  const prev = gaps[gaps.length - 1] ?? Promise.resolve();
  const now = Date.now();
  const due = Math.max(0, lastPageAt + MIN_PAGE_GAP_MS - now);
  const mine = prev.then(async () => {
    if (due) await wait(due);
    lastPageAt = Date.now();
  });
  gaps.push(mine);
  if (gaps.length > 8) gaps.shift();
  await mine;
}

async function get(url: string, accept: string): Promise<{ body: string; etag: string | null } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BRAND.user_agent, Accept: accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store", // the site sends no-store anyway; be explicit
    });
    if (!res.ok) {
      console.warn(`[docs] ${res.status} for ${url}`);
      return null;
    }
    return { body: await res.text(), etag: res.headers.get("etag") };
  } catch (e) {
    console.warn(`[docs] fetch failed for ${url}:`, (e as Error).message);
    return null;
  }
}

export async function fetchIndex(): Promise<{ body: string; etag: string | null } | null> {
  return get(runtime.docs.indexPath, "application/json");
}

export async function fetchDocPage(slug: string): Promise<{ body: string; etag: string | null } | null> {
  if (!runtime.docs.fetchPages) return null;
  await pageThrottle();
  const clean = slug.replace(/^\/+/, "").replace(/\.html?$/, "");
  return get(`${runtime.docs.baseUrl}/docs/${clean}`, "text/html");
}

/**
 * Optional: the landing page carries sections the docs do not (Toolbelt). Only
 * used by the curated supplement's drift check, never at answer time.
 */
export async function fetchLanding(): Promise<string | null> {
  await pageThrottle();
  const r = await get(runtime.docs.landingUrl, "text/html");
  return r?.body ?? null;
}
