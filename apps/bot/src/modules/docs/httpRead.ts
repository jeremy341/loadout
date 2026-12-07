// One bounded public HTTP read for the Docs source: a time limit, a size limit, and no redirect except one that only adds or
// drops a trailing slash on the same origin. API: createReader(options) -> read(url) -> body or null.
import type { Logger } from "../../types";

const MAX_REDIRECTS = 2;
const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);

export type ReaderOptions = { fetcher: typeof fetch; timeoutMs: number; maxBytes: number; log: Logger };
type Step = { body: string | null; next: string | null };
type ChunkReader = {
  read(): Promise<{ done: true; value?: unknown } | { done: false; value: Uint8Array }>;
  cancel(): Promise<unknown>;
};

// The body in chunks, or null as soon as it passes the size limit.
async function readChunks(reader: ChunkReader, maxBytes: number): Promise<Uint8Array[] | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) return chunks;
    total += part.value.byteLength;
    if (total > maxBytes) { await reader.cancel(); return null; }
    chunks.push(part.value);
  }
}

function decode(chunks: readonly Uint8Array[]): string {
  const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function boundedBody(response: Response, maxBytes: number): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks = await readChunks(reader, maxBytes);
  return chunks ? decode(chunks) : null;
}

// Same origin, query and route, no fragment: the two paths differ by a trailing slash and nothing else.
function differsBySlashOnly(source: URL, target: URL): boolean {
  const sameShape = target.origin === source.origin && target.search === source.search && !target.hash;
  if (!sameShape || target.pathname === source.pathname) return false;
  return target.pathname.replace(/\/+$/, "") === source.pathname.replace(/\/+$/, "");
}

function trailingSlashRedirect(from: string, location: string | null): string | null {
  if (!location) return null;
  try {
    const source = new URL(from);
    const target = new URL(location, source);
    return differsBySlashOnly(source, target) ? target.href : null;
  } catch { return null; }
}

async function readOnce({ fetcher, timeoutMs, maxBytes }: ReaderOptions, url: string): Promise<Step> {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { accept: "text/html, application/xml" } });
  if (REDIRECT_STATUSES.has(response.status)) return { body: null, next: trailingSlashRedirect(url, response.headers.get("location")) };
  if (!response.ok) return { body: null, next: null };
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) return { body: null, next: null };
  return { body: await boundedBody(response, maxBytes), next: null };
}

async function followRedirects(options: ReaderOptions, url: string): Promise<string | null> {
  let target = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const step = await readOnce(options, target);
    if (!step.next) return step.body;
    target = step.next;
  }
  return null;
}

export function createReader(options: ReaderOptions): (url: string) => Promise<string | null> {
  return async (url) => {
    try {
      return await followRedirects(options, url);
    } catch (error) {
      options.log.debug("docs_http_read_failed", { error: error instanceof Error ? error.name : "unknown" });
      return null;
    }
  };
}
