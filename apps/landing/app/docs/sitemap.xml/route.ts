import { getDocs } from "../docs-source";
import { siteConfig } from "../../site-config";

// A plain list of the public Docs pages, for the Slack bot's Docs reader. It is separate from /sitemap.xml, which lists
// only the homepage and only when indexing is allowed. The list is built at build time: the Docs folder sits outside
// apps/landing and is not part of the Nest release archive, so reading it per request would answer 500 there. When the
// site address is not configured the addresses are root-relative, and the bot resolves them against its own SITE_BASE_URL.
// The reviewer host has no sitemap of any kind; next.config.ts blocks this path on that host.
export const dynamic = "force-static";

export function docsSitemapXml(origin: string, slugs: readonly string[]): string {
  const urls = slugs.map((slug) => `  <url><loc>${origin}/docs/${slug}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function GET(): Response {
  const body = docsSitemapXml(siteConfig.origin ?? "", getDocs().map((page) => page.slug));
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
