// Where the documentation is shown. A signed-in participant reads it inside the participant platform (the sidebar, the top bar with
// the Ore chip and the account menu, the Docs link current). Everyone else gets the public documentation layout. The pages, the
// addresses and the words are the same in both; only the frame around them changes.
export type DocsLayoutKind = "platform" | "public";

export function docsLayoutFor(viewer: { id: string } | null | undefined): DocsLayoutKind {
  return viewer ? "platform" : "public";
}

// The link back out of the documentation, one per layout.
export const DOCS_BACK: Record<DocsLayoutKind, { href: string; label: string }> = {
  platform: { href: "/dashboard/projects", label: "Back to projects" },
  public: { href: "/", label: "Back to LOADOUT" },
};

// True for /docs and every page under it.
export function isDocsPath(pathname: string): boolean {
  return pathname === "/docs" || pathname.startsWith("/docs/");
}

// A signed-in participant can reach the docs from two places: the homepage (the Docs button, the footer, a FAQ link) or the
// dashboard (the Docs link in the sidebar). The way back, and the logo, follow the one they came from.
export type DocsOrigin = "home" | "projects";
export const DOCS_ORIGIN_KEY = "loadout-docs-origin";

// What a page that is not documentation says about where the reader is coming from. Other pages (the shop, a form) say nothing,
// so the last answer stands.
export function docsOriginFor(pathname: string): DocsOrigin | null {
  if (pathname === "/") return "home";
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return "projects";
  return null;
}

export function docsBackFor(layout: DocsLayoutKind, origin: DocsOrigin | null): { href: string; label: string } {
  if (layout === "platform" && origin === "home") return { href: "/", label: "Back to homepage" };
  return DOCS_BACK[layout];
}
