import { isReviewHost } from "@/lib/reviewer/host";
import { getDocs } from "../docs-source";
import { siteConfig } from "../../site-config";

// A plain list of the public Docs pages, for the Slack bot's Docs reader. It is separate from /sitemap.xml, which lists
// only the homepage and only when indexing is allowed. The pages are public already (see proxy.ts); the reviewer host
// has no sitemap of any kind, so it answers 404 there.
export const dynamic = "force-dynamic";

export function docsSitemapXml(origin: string, slugs: readonly string[]): string {
  const urls = slugs.map((slug) => `  <url><loc>${origin}/docs/${slug}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export async function GET(request: Request): Promise<Response> {
  if (isReviewHost(request.headers.get("host"))) return new Response("Not found", { status: 404 });
  const origin = siteConfig.origin ?? new URL(request.url).origin;
  const body = docsSitemapXml(origin, getDocs().map((page) => page.slug));
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
