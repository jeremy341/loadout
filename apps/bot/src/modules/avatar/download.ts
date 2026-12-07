// Downloads one avatar from Slack's avatar hosts. Redirects are followed by hand, and every hop is checked against the host list
// (rules.ts avatarUrl). One timeout covers the whole download, the body included, and the body is capped while it streams. The
// request carries no token and no cookie.
// API: downloadAvatar(url, deps) -> { ok: true, bytes } or { ok: false, reason }, and it never throws.
//      deps = { fetch, timeoutMs, maxBytes, maxRedirects }.
import { avatarUrl } from "./rules";

export type DownloadDeps = { fetch: typeof fetch; timeoutMs: number; maxBytes: number; maxRedirects: number };
export type DownloadReason = "host" | "timeout" | "too_large" | "http" | "failed";
export type DownloadResult = { ok: true; bytes: Uint8Array } | { ok: false; reason: DownloadReason };

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class TimedOut extends Error {}

export async function downloadAvatar(url: string, deps: DownloadDeps): Promise<DownloadResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimedOut("timeout")), deps.timeoutMs);
  });
  try {
    return await Promise.race([followRedirects(url, deps, controller.signal), timeout]);
  } catch (err) {
    controller.abort();
    return { ok: false, reason: err instanceof TimedOut ? "timeout" : "failed" };
  } finally {
    clearTimeout(timer);
  }
}

// Each hop is checked before it is requested. A redirect to another host, or to plain http, is refused at that hop.
async function followRedirects(start: string, deps: DownloadDeps, signal: AbortSignal): Promise<DownloadResult> {
  let current = start;
  for (let hop = 0; hop <= deps.maxRedirects; hop++) {
    const url = avatarUrl(current);
    if (!url) return { ok: false, reason: "host" };
    const res = await deps.fetch(url, { redirect: "manual", signal });
    if (!REDIRECT_STATUSES.has(res.status)) return await readBody(res, deps.maxBytes);
    const next = res.headers.get("location");
    await res.body?.cancel().catch(() => undefined);
    if (!next) return { ok: false, reason: "http" };
    current = new URL(next, url).href;
  }
  return { ok: false, reason: "http" };
}

async function readBody(res: Response, maxBytes: number): Promise<DownloadResult> {
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, reason: "http" };
  }
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > maxBytes) {
    await res.body.cancel().catch(() => undefined);
    return { ok: false, reason: "too_large" };
  }
  return readChunks(res.body, maxBytes);
}

// A picture over the cap is stopped as soon as it is known to be too big.
async function readChunks(body: NonNullable<Response["body"]>, maxBytes: number): Promise<DownloadResult> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, reason: "too_large" };
    }
    chunks.push(value);
  }
  return { ok: true, bytes: join(chunks, total) };
}

function join(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}
