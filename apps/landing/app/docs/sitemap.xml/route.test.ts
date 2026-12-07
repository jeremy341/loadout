import { describe, expect, test } from "bun:test";
import { GET, docsSitemapXml } from "./route";

describe("docs sitemap for the bot", () => {
  test("lists each slug as an absolute docs url", () => {
    const xml = docsSitemapXml("https://site.test", ["ore", "faq"]);
    expect(xml).toContain("<loc>https://site.test/docs/ore</loc>");
    expect(xml).toContain("<loc>https://site.test/docs/faq</loc>");
  });

  test("serves every public docs page", async () => {
    const response = await GET(new Request("http://localhost:3000/docs/sitemap.xml", { headers: { host: "localhost:3000" } }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(await response.text()).toMatch(/<loc>[^<]+\/docs\/[a-z0-9-]+<\/loc>/);
  });
});
