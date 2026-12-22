import { describe, expect, test } from "bun:test";

describe("public route canonical metadata", () => {
  test("home, accessibility, and Docs pages use their own paths", { timeout: 15_000 }, async () => {
    const previousSiteUrl = process.env.NEXT_PUBLIC_LOADOUT_SITE_URL;
    process.env.NEXT_PUBLIC_LOADOUT_SITE_URL = "https://loadout.example";
    try {
      const [home, accessibility, docsRoute] = await Promise.all([
        import("./page"),
        import("./accessibility/page"),
        import("./docs/[slug]/page"),
      ]);
      const homeMetadata = Reflect.get(home, "metadata") as {
        alternates?: { canonical?: string };
        openGraph?: { url?: string };
      } | undefined;
      const docsMetadata = await docsRoute.generateMetadata({ params: Promise.resolve({ slug: "start" }) });
      expect([
        homeMetadata?.alternates?.canonical,
        accessibility.metadata.alternates?.canonical,
        docsMetadata.alternates?.canonical,
      ]).toEqual(["/", "/accessibility", "/docs/start"]);
      expect([
        homeMetadata?.openGraph?.url,
        accessibility.metadata.openGraph?.url,
        docsMetadata.openGraph?.url,
      ]).toEqual([
        "https://loadout.example/",
        "https://loadout.example/accessibility",
        "https://loadout.example/docs/start",
      ]);
    } finally {
      if (previousSiteUrl === undefined) delete process.env.NEXT_PUBLIC_LOADOUT_SITE_URL;
      else process.env.NEXT_PUBLIC_LOADOUT_SITE_URL = previousSiteUrl;
    }
  });
});
