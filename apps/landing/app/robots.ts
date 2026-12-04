import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { isReviewHost } from "@/lib/reviewer/host";
import { siteConfig } from "./site-config";

// The Docs are public and the Slack bot answers from them, so they have to stay fetchable while the rest of the
// site is pre-launch. Indexing is already held shut by the per-page `noindex, nofollow` meta and the empty sitemap,
// so `Disallow: /` was only ever keeping readers away from the pages they are meant to use.
const BOT_READABLE = ["/docs/", "/docs/search-index.json"];

// The reviewer site (review.<domain>) shares this file, since robots.txt is a static path the proxy skips. It is never indexed.
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (isReviewHost((await headers()).get("host"))) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // Longest match wins, so the Docs open while every other path stays disallowed until the owner turns indexing on.
    rules: siteConfig.allowIndexing
      ? { userAgent: "*", allow: "/" }
      : { userAgent: "*", disallow: "/", allow: BOT_READABLE },
    sitemap: siteConfig.allowIndexing ? `${siteConfig.origin}/sitemap.xml` : undefined,
  };
}
