import { describe, expect, test } from "bun:test";
import { createHttpDocsSource } from "./httpSource";

const logger = { debug() {}, info() {}, warn() {}, error() {} };

// A fetch stand-in. Bun's typeof fetch also has preconnect, which these mocks never call.
function fetchMock(impl: () => Promise<Response>): typeof fetch {
  return Object.assign(impl, { preconnect: () => {} });
}

describe("HTTP Docs source", () => {
  test("turns published Docs pages into sections and caches them", async () => {
    let calls = 0;
    const fetchImpl = (async (input: string | URL | Request) => {
      calls++;
      const url = String(input);
      if (url.endsWith("sitemap.xml")) return new Response("<urlset><url><loc>https://site.test/docs/progress</loc></url></urlset>");
      return new Response("<html><title>Progress</title><h1>Ore</h1><p>Published Ore information.</p></html>");
    }) as typeof fetch;
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    expect(await docs.pages()).toEqual([{ path: "/docs/progress", title: "Progress" }]);
    const count = calls;
    expect(await docs.pageText("/docs/progress")).toContain("Published Ore information");
    expect(calls).toBe(count);
  });
  test("resolves root-relative sitemap addresses against its own base address", async () => {
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("sitemap.xml")) return new Response("<urlset><url><loc>/docs/progress</loc></url></urlset>");
      return new Response("<html><title>Progress</title><h1>Ore</h1><p>Published Ore information.</p></html>");
    }) as typeof fetch;
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    expect(await docs.pages()).toEqual([{ path: "/docs/progress", title: "Progress" }]);
  });
  test("fails closed on timeout, oversize, bad status and offline", async () => {
    const responses = [
      fetchMock(async () => { throw new DOMException("timeout", "TimeoutError"); }),
      fetchMock(async () => { throw new Error("offline"); }),
      fetchMock(async () => new Response("x".repeat(32))),
      fetchMock(async () => new Response("unavailable", { status: 503 })),
    ];
    for (const fetch of responses) {
      const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch, log: logger, maxBytes: 16, timeoutMs: 1 });
      expect(await docs.pages()).toEqual([]);
      expect(await docs.pageText("/docs/progress")).toBeNull();
    }
  });
});
