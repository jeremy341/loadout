// The Docs source's page cache. A page is kept for refreshMs; a failed fetch is remembered for failureMs (a dead page is not
// re-fetched on every question), concurrent cold reads share one fetch, and an expired page is served stale if its refresh fails.
// API: createPageCache(options) -> { page(url), peek(url) }.
export type PageCacheOptions = {
  read(url: string): Promise<string | null>;
  now(): number;
  refreshMs: number;
  failureMs: number;
  maxPages: number;
  // Called for each page dropped to stay within maxPages.
  onEvict(url: string): void;
};

export type PageCache = { page(url: string): Promise<string | null>; peek(url: string): string | undefined };

export function createPageCache(options: PageCacheOptions): PageCache {
  const { read, now, refreshMs, failureMs, maxPages, onEvict } = options;
  const htmlCache = new Map<string, { at: number; html: string }>();
  const failedUntil = new Map<string, number>();
  const inflight = new Map<string, Promise<string | null>>();

  function trim(): void {
    while (htmlCache.size > maxPages) {
      const oldest = htmlCache.keys().next().value;
      if (oldest === undefined) return;
      htmlCache.delete(oldest);
      onEvict(oldest);
    }
  }

  function settle(url: string, html: string | null): string | null {
    if (html !== null) {
      htmlCache.set(url, { at: now(), html });
      failedUntil.delete(url);
      trim();
      return html;
    }
    failedUntil.set(url, now() + failureMs);
    return htmlCache.get(url)?.html ?? null;
  }

  function page(url: string): Promise<string | null> {
    const cached = htmlCache.get(url);
    if (cached && now() - cached.at < refreshMs) return Promise.resolve(cached.html);
    if ((failedUntil.get(url) ?? 0) > now()) return Promise.resolve(cached?.html ?? null);
    const running = inflight.get(url);
    if (running) return running;
    const task = read(url).then((html) => settle(url, html)).finally(() => { inflight.delete(url); });
    inflight.set(url, task);
    return task;
  }

  return { page, peek: (url) => htmlCache.get(url)?.html };
}
