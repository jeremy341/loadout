import { describe, expect, test } from "bun:test";

describe("public preview configuration", () => {
  test("a Vercel preview stays unindexed even when indexing is enabled", async () => {
    const previous = {
      siteUrl: process.env.NEXT_PUBLIC_LOADOUT_SITE_URL,
      allowIndexing: process.env.LOADOUT_ALLOW_INDEXING,
      vercelEnv: process.env.VERCEL_ENV,
    };
    process.env.NEXT_PUBLIC_LOADOUT_SITE_URL = "https://preview.loadout.example";
    process.env.LOADOUT_ALLOW_INDEXING = "true";
    process.env.VERCEL_ENV = "preview";
    try {
      const { siteConfig } = await import("./site-config");
      expect(siteConfig.allowIndexing).toBe(false);
    } finally {
      if (previous.siteUrl === undefined) delete process.env.NEXT_PUBLIC_LOADOUT_SITE_URL;
      else process.env.NEXT_PUBLIC_LOADOUT_SITE_URL = previous.siteUrl;
      if (previous.allowIndexing === undefined) delete process.env.LOADOUT_ALLOW_INDEXING;
      else process.env.LOADOUT_ALLOW_INDEXING = previous.allowIndexing;
      if (previous.vercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previous.vercelEnv;
    }
  });
});
