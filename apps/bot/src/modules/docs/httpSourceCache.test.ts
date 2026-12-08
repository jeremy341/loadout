import { describe, expect, test } from "bun:test";
import { createHttpDocsSource } from "./httpSource";

const logger = { debug() {}, info() {}, warn() {}, error() {} };
const SITEMAP = "<urlset><url><loc>https://site.test/docs/progress</loc></url><url><loc>https://site.test/docs/shipping</loc></url></urlset>";
const PAGES: Record<string, string> = {
  "https://site.test/docs/progress": "<html><title>Progress</title><h2 id=\"hours\">Ore per hour</h2><p>You earn 10 Ore per hour.</p><h2 id=\"levels\">Levels</h2><p>Level 15 needs 178 approved hours of solid work and a long list of other words that make this section much longer than the first one.</p></html>",
  "https://site.test/docs/shipping": "<html><title>Shipping</title><h2 id=\"boxes\">Boxes</h2><p>Boxes travel by post. Generally speaking, how to do it is a matter of weeks.</p></html>",
};

function site(overrides: Record<string, () => Response | Promise<Response>> = {}) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const custom = overrides[url];
    if (custom) return custom();
    if (url.endsWith("sitemap.xml")) return new Response(SITEMAP);
    const html = PAGES[url];
    return html ? new Response(html) : new Response("missing", { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("search pre-filter", () => {
  test("ignores stop words and matches whole words, so a short relevant section is not cut", async () => {
    const { fetchImpl } = site();
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    const hits = await docs.search("how do I get ore per hour?", 5);
    expect(hits[0]?.section.anchor).toBe("hours");
    // "how", "do", "a", "to" sit in the shipping text too, but they are stop words and never count as a match.
    expect(hits.some((hit) => hit.section.anchor === "boxes")).toBe(false);
  });

  test("a word inside a longer word is not a match", async () => {
    const { fetchImpl } = site();
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    expect(await docs.search("gen", 5)).toEqual([]);
    expect(await docs.search("the a how", 5)).toEqual([]);
  });

  test("plurals and synonyms match", async () => {
    const { fetchImpl } = site();
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    expect((await docs.search("levels", 5))[0]?.section.anchor).toBe("levels");
    expect((await docs.search("currency", 5))[0]?.section.anchor).toBe("hours");
  });
});

describe("page cache", () => {
  test("a dead page is not fetched again for every question, and is retried after the failure window", async () => {
    let clock = 0;
    let broken = true;
    const { fetchImpl, calls } = site({ "https://site.test/docs/shipping": () => (broken ? new Response("down", { status: 503 }) : new Response(PAGES["https://site.test/docs/shipping"])) });
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => clock, refreshMs: 10_000, failureMs: 1_000 });
    await docs.pages();
    expect(await docs.pageText("/docs/shipping")).toBeNull();
    expect(await docs.pageText("/docs/shipping")).toBeNull();
    expect(calls.filter((url) => url.endsWith("/docs/shipping"))).toHaveLength(1);
    broken = false;
    clock = 1_500;
    expect(await docs.pageText("/docs/shipping")).toContain("Boxes travel");
  });

  test("an expired page whose refresh fails is served stale instead of vanishing", async () => {
    let clock = 0;
    let broken = false;
    const { fetchImpl } = site({ "https://site.test/docs/progress": () => (broken ? new Response("down", { status: 500 }) : new Response(PAGES["https://site.test/docs/progress"])) });
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => clock, refreshMs: 1_000, failureMs: 100 });
    expect(await docs.pageText("/docs/progress")).toContain("178");
    broken = true;
    clock = 5_000;
    expect(await docs.pageText("/docs/progress")).toContain("178");
  });

  test("concurrent cold questions share one sitemap read and one fetch per page", async () => {
    const { fetchImpl, calls } = site();
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    await Promise.all([docs.pages(), docs.pages(), docs.search("hours", 3), docs.pageText("/docs/progress")]);
    expect(calls.filter((url) => url.endsWith("sitemap.xml"))).toHaveLength(1);
    expect(calls.filter((url) => url.endsWith("/docs/progress"))).toHaveLength(1);
  });

  test("a failed sitemap refresh keeps the last good page list", async () => {
    let clock = 0;
    let down = false;
    const { fetchImpl } = site({ "https://site.test/docs/sitemap.xml": () => (down ? new Response("down", { status: 503 }) : new Response(SITEMAP)), "https://site.test/sitemap.xml": () => new Response("down", { status: 503 }) });
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => clock, refreshMs: 1_000, failureMs: 100 });
    expect(await docs.pages()).toHaveLength(2);
    down = true;
    clock = 2_000;
    expect(await docs.pages()).toHaveLength(2);
  });

  test("the version only changes when the content changes, not on every refresh", async () => {
    let clock = 0;
    let body = PAGES["https://site.test/docs/progress"] ?? "";
    const { fetchImpl } = site({ "https://site.test/docs/progress": () => new Response(body) });
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => clock, refreshMs: 1_000 });
    const first = await docs.version();
    clock = 5_000;
    expect(await docs.version()).toBe(first);
    body = body.replace("178", "180");
    clock = 10_000;
    expect(await docs.version()).not.toBe(first);
  });
});

describe("redirects", () => {
  test("follows a same-origin redirect that only adds a trailing slash", async () => {
    const { fetchImpl, calls } = site({
      "https://site.test/docs/progress": () => new Response(null, { status: 308, headers: { location: "/docs/progress/" } }),
      "https://site.test/docs/progress/": () => new Response(PAGES["https://site.test/docs/progress"]),
    });
    const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
    expect(await docs.pageText("/docs/progress")).toContain("178");
    expect(calls).toContain("https://site.test/docs/progress/");
  });

  test("never follows a redirect to another origin, another path or a loop", async () => {
    const targets = ["https://evil.test/docs/progress", "https://site.test/other", "https://site.test/docs/progress/"];
    for (const location of targets) {
      const { fetchImpl, calls } = site({
        "https://site.test/docs/progress": () => new Response(null, { status: 302, headers: { location } }),
        "https://site.test/docs/progress/": () => new Response(null, { status: 302, headers: { location: "/docs/progress" } }),
      });
      const docs = createHttpDocsSource({ baseUrl: "https://site.test", fetch: fetchImpl, log: logger, now: () => 1 });
      expect(await docs.pageText("/docs/progress")).toBeNull();
      expect(calls.some((url) => url.startsWith("https://evil.test"))).toBe(false);
      expect(calls.length).toBeLessThan(6);
    }
  });
});
