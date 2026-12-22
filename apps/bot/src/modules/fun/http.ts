// One bounded JSON read from an outside service: https only, no redirects followed, a timeout and a size cap. A failure of any kind
// is null, so a caller only has to handle "no answer".
// API: getJson(fetch, url, { headers?, timeoutMs?, maxBytes? }) -> Promise<unknown | null>.
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_BYTES = 256 * 1024;

export type JsonOptions = { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number };

export async function getJson(fetcher: typeof fetch, url: string, options: JsonOptions = {}): Promise<unknown | null> {
  if (!url.startsWith("https://")) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetcher(url, { headers: { accept: "application/json", ...options.headers }, redirect: "manual", signal: controller.signal });
    if (!response.ok) return null;
    const body = await response.text();
    if (body.length > (options.maxBytes ?? DEFAULT_MAX_BYTES)) return null;
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
