// The reviewer site is a separate site on its own host, not a part of the participant dashboard. Any host whose first
// label is exactly "review" belongs to it: review.localhost:3011 while developing, a review.<domain> address in
// production. proxy.ts rewrites that host to the internal /reviewer route tree and answers 404 for /reviewer on every
// other host. Both checks use this one function so the rule lives in one place.

export const REVIEWER_PREFIX = "/reviewer";

// "review.localhost:3011" and "review.example.com" match. "reviewer.example.com", "localhost:3011", "www.example.com" and
// a bare "review" do not: the first label must be "review" and there must be a domain after it.
//
// The Host header is whatever the client sent, so on a deployment that fronts the app with its own routing, set
// LOADOUT_REVIEW_HOST to the one real review address (for example "review.example.com"; several may be comma separated). When it
// is set, only those hosts match and the "review." first-label rule no longer applies, so a forged Host cannot reach the tree.
// Production fails closed: with the variable unset no host matches, and the review site is unavailable until someone configures it.
// Locally the "review." rule still applies so review.localhost:3011 works without any setup. Every caller (proxy.ts, the layout,
// apiGuard.ts and ticketsApi.ts) uses this one function, so they all inherit the same rule.
export function isReviewHost(host: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (!host) return false;
  const full = host.trim().toLowerCase();
  const name = full.replace(/:\d+$/, "");
  const allowed = (env.LOADOUT_REVIEW_HOST ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  if (allowed.length > 0) return allowed.some((entry) => entry === full || entry === name);
  if (env.NODE_ENV === "production") return false;
  const labels = name.split(".");
  return labels.length >= 2 && labels[0] === "review" && labels.slice(1).every((label) => label.length > 0);
}

// Pages whose HTML depends on who is signed in. They must never be stored by a shared cache or served to someone else.
const PRIVATE_PREFIXES = ["/dashboard", "/docs", "/review-queue"] as const;

export function isPrivatePagePath(pathname: string): boolean {
  const path = pathname.toLowerCase();
  return PRIVATE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

// The internal route for an address seen on the review host: "/" is the queue at /reviewer, "/ship/abc" is
// /reviewer/ship/abc. The search string is carried by the caller.
export function reviewerRoute(pathname: string): string {
  return pathname === "/" || pathname === "" ? REVIEWER_PREFIX : `${REVIEWER_PREFIX}${pathname}`;
}

// True for /reviewer and anything below it, which must not answer on a non-review host.
export function isReviewerRoute(pathname: string): boolean {
  return pathname === REVIEWER_PREFIX || pathname.startsWith(`${REVIEWER_PREFIX}/`);
}

// The address a visitor sees, from a path that may be either the browser's or the internal one (the client router can
// report either, depending on the render). "/reviewer/ship/abc" and "/ship/abc" both become "/ship/abc".
export function publicPath(pathname: string): string {
  if (!isReviewerRoute(pathname)) return pathname || "/";
  return pathname.slice(REVIEWER_PREFIX.length) || "/";
}

// Addresses the reviewer site used before it moved to Pixl's paths (the queue at /review, a desk at /review/[id], the tabs under
// /review, and Pixl's own names for community goals and show-n-tell). The proxy sends them to the new address so a saved link or
// an old bookmark still lands. "/" is not here: it is the Overview now, and the old queue answered at the same address.
// A target may carry a query (a view of the page it now lives on); movedUrl adds it to the visitor's own query.
const MOVED: Record<string, string> = {
  "/hardware": "/review?kind=hardware",
  "/spot-check": "/review/spot-check",
  "/reviewed": "/review/reviewed",
  "/stats": "/review/stats",
  "/log": "/review/log",
  "/guidelines": "/review/guidelines",
  "/proposed-bans": "/review/proposed-bans",
  "/goals": "/community-goals",
  "/show-and-tell": "/show-n-tell",
  // The Custom Orders desk joined the fulfilment desk (14 Dec 2026).
  "/custom-orders": "/fulfillment",
  // /review/hardware had a page that only redirected (21 Dec 2026).
  "/review/hardware": "/review?kind=hardware",
  // The sample-only shop detail page and the Erasure preview were removed (27 Dec 2026).
  "/shop-detail": "/shop",
  "/review/erasure": "/review/macros",
};

// Two review pages were split into tabs of their own (24 Dec 2026). Which tab an old address means depends on its `view`.
const SPLIT: Record<string, { view: string; matching: string; otherwise: string }> = {
  "/review/second-pass": { view: "bans", matching: "/review/proposed-bans", otherwise: "/review/spot-check" },
  "/second-pass": { view: "bans", matching: "/review/proposed-bans", otherwise: "/review/spot-check" },
  "/review/history": { view: "notes", matching: "/review/audit", otherwise: "/review/log" },
};

const trimmed = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

// Where an old address now lives, or null when the address has not moved. A ship's address, /ship/abc, becomes /review/abc.
export function movedTo(pathname: string, query?: URLSearchParams): string | null {
  const path = trimmed(pathname);
  if (Object.hasOwn(SPLIT, path)) {
    const split = SPLIT[path];
    return query?.get("view") === split.view ? split.matching : split.otherwise;
  }
  if (Object.hasOwn(MOVED, path)) return MOVED[path];
  // Ship numbers follow Pixl's: sh-2041 is now 2041 (the desk is /review/2041), so the old sh- form still lands.
  const old = /^\/(?:ship|review)\/sh-(\d+)$/.exec(path);
  if (old) return `/review/${old[1]}`;
  // The old Custom Order addresses open the one order page. A label address with a bare number gets the order's ref.
  const custom = /^\/custom-orders\/([a-z0-9]+)$/i.exec(path);
  if (custom) return `/fulfillment/co-${custom[1]}`;
  const label = /^\/fulfillment\/label\/(\d+)$/.exec(path);
  if (label) return `/fulfillment/label/lo-${label[1]}`;
  const ship = /^\/ship\/([^/]+)$/.exec(path);
  return ship ? `/review/${ship[1]}` : null;
}

// Points a copy of the request's address at where it moved: the new path, the visitor's query, then the target's own parameters,
// which win. The `view` of a split page only chose the tab, so it is not carried over.
export function movedUrl<T extends { pathname: string; searchParams: URLSearchParams }>(to: T, moved: string): T {
  const target = new URL(moved, "http://moved.invalid");
  if (Object.hasOwn(SPLIT, trimmed(to.pathname))) to.searchParams.delete("view");
  to.pathname = target.pathname;
  for (const [key, value] of target.searchParams) to.searchParams.set(key, value);
  return to;
}

// The static files the proxy lets through: the folders under public/ and the root metadata files (robots, sitemap, icons and the
// social images). A dot does not make a file. A dynamic segment such as a handle, a form key or a slug can hold one, and that is a
// page, so it goes through the gate and the review host like any other.
const STATIC_FILE_PATH = /^\/(?:fonts|vendor|loadout)\/|^\/(?:robots\.txt|sitemap\.xml|icon\.svg|apple-icon\.png|opengraph-image\.|favicon\.ico)/;

export function isStaticFilePath(pathname: string): boolean {
  return STATIC_FILE_PATH.test(pathname);
}

// The matcher for proxy.ts. It skips Next internals, the API and the static files above. It has to be a constant there, so proxy.ts
// repeats it and a test keeps the two equal.
export const PROXY_MATCHER = "/((?!_next|api|fonts/|vendor/|loadout/|robots\\.txt|sitemap\\.xml|icon\\.svg|apple-icon\\.png|opengraph-image\\.|favicon\\.ico).*)";
