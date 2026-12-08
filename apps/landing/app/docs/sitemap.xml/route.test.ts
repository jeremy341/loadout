import { describe, expect, test } from "bun:test";
import { GET, docsSitemapXml, dynamic } from "./route";

describe("docs sitemap for the bot", () => {
  test("lists each slug as an absolute docs url", () => {
    const xml = docsSitemapXml("https://site.test", ["ore", "faq"]);
    expect(xml).toContain("<loc>https://site.test/docs/ore</loc>");
    expect(xml).toContain("<loc>https://site.test/docs/faq</loc>");
  });

  test("is built at build time and works without a request", async () => {
    expect(dynamic).toBe("force-static");
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(await response.text()).toMatch(/<loc>[^<]*\/docs\/[a-z0-9-]+<\/loc>/);
  });

  test("uses root-relative addresses when the site address is not set", () => {
    expect(docsSitemapXml("", ["ore"])).toContain("<loc>/docs/ore</loc>");
  });
});
