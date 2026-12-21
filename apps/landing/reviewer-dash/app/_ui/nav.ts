import type { GlyphName } from "@hackclub/icons";
import { publicPath } from "@/lib/reviewer/host";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";

export interface NavItem {
  // A path, optionally with a query ("/fulfillment?status=fulfillers"). The query only matters for the active highlight.
  href: string;
  label: string;
  glyph: GlyphName;
  // Other address prefixes that belong to this entry, so a detail page lights its list ("/fulfillers/abc" lights Fulfillers).
  also?: string[];
}

export interface NavGroup {
  id: string;
  label: string;
  glyph: GlyphName;
  items: NavItem[];
}

// One model for the whole site. `primary` are the everyday links: the top of the owner's rail, and the whole slim bar for every other
// role. `groups` exist for owners only and become the rail's collapsible sections. The command palette and the g shortcuts read both.
export interface NavModel {
  layout: "sidebar" | "bar";
  primary: NavItem[];
  groups: NavGroup[];
}

type Gate = boolean;

function pick(items: [Gate, NavItem][]): NavItem[] {
  return items.filter(([show]) => show).map(([, item]) => item);
}

// Role-filtered nav. Each page still re-checks with requirePage(); this only decides what's worth showing, and every entry uses the
// gate its page already has (lib/reviewer/route-matrix.ts lists them, and nav.test.ts checks the two agree).
export function buildNav(access: AdminAccess): NavModel {
  const owner = access.isOwner;
  const reviewer = owner || access.isReviewer;

  const primary = pick([
    [owner, { href: "/", label: "Overview", glyph: "dashboard-meter" }],
    [!owner && access.isReviewer, { href: "/review/stats", label: "My stats", glyph: "dashboard-meter" }],
    [reviewer, { href: "/review", label: "Review", glyph: "view" }],
    [!reviewer && access.canFraudReview, { href: "/review/fraud-reviews", label: "Integrity reviews", glyph: "view" }],
    [reviewer, { href: "/projects", label: "Projects", glyph: "rep" }],
    [owner || access.isHelper, { href: "/tickets", label: "Tickets", glyph: "support" }],
    [owner || access.isFulfiller, { href: "/fulfillment", label: "Fulfilment", glyph: "package" }],
  ]);

  // Grouped by what the page is for. Every link is a page that exists on this site. Only owners have groups.
  const all: NavGroup[] = [
    {
      id: "people",
      label: "People",
      glyph: "people-3",
      items: pick([
        [owner, { href: "/players", label: "Builders", glyph: "people-3" }],
        [owner, { href: "/reviewers", label: "Reviewers", glyph: "checkmark" }],
        // The fulfiller roster (owners), next to the desk it staffs.
        [owner, { href: "/fulfillers", label: "Fulfillers", glyph: "package" }],
        [owner, { href: "/admins", label: "Team & roles", glyph: "person" }],
      ]),
    },
    {
      id: "moderation",
      label: "Moderation",
      glyph: "private",
      items: pick([
        [owner, { href: "/reports", label: "Reports", glyph: "message-exclamation" }],
        [owner, { href: "/violations", label: "Violations", glyph: "message" }],
        [owner, { href: "/bans", label: "Bans", glyph: "private" }],
        [owner, { href: "/notify", label: "Notify", glyph: "notification" }],
      ]),
    },
    {
      id: "content",
      label: "Shop and content",
      glyph: "bag",
      items: pick([
        [owner, { href: "/shop", label: "Shop", glyph: "bag" }],
        [owner, { href: "/shop-detail", label: "Item details", glyph: "search" }],
        [owner, { href: "/events", label: "Events", glyph: "explore" }],
        [owner, { href: "/show-n-tell", label: "Show & Tell", glyph: "photo" }],
        [owner, { href: "/community-goals", label: "Community goals", glyph: "rep" }],
        [owner, { href: "/referrals", label: "Referrals", glyph: "member-add" }],
        [owner, { href: "/ideas", label: "Ideas", glyph: "idea" }],
        [owner, { href: "/forms", label: "Forms", glyph: "list" }],
        [owner, { href: "/news", label: "News", glyph: "post" }],
      ]),
    },
    {
      id: "programme",
      label: "Programme",
      glyph: "bank",
      items: pick([
        [owner, { href: "/operations", label: "Operations", glyph: "clock" }],
        [owner, { href: "/budget", label: "Budget", glyph: "payment" }],
      ]),
    },
    {
      id: "review-settings",
      label: "Review settings",
      glyph: "settings",
      items: pick([
        [owner, { href: "/review/macros", label: "Review macros", glyph: "docs" }],
        [owner, { href: "/review/pay", label: "Pay and perks", glyph: "payment" }],
        [owner, { href: "/review/erasure", label: "Erasure", glyph: "delete" }],
        [owner, { href: "/review/age-exceptions", label: "Age exceptions", glyph: "important" }],
      ]),
    },
    // Pixl's Account group. Every staff role may mint an MCP token for itself (what it can do still follows the role); the other roles
    // reach the page from Settings, because only owners have groups.
    {
      id: "account",
      label: "Account",
      glyph: "person",
      items: pick([[owner, { href: "/mcp", label: "MCP access", glyph: "code" }]]),
    },
  ];

  return { layout: owner ? "sidebar" : "bar", primary, groups: all.filter((g) => g.items.length > 0) };
}

export function navItems(nav: NavModel): NavItem[] {
  return [...nav.primary, ...nav.groups.flatMap((g) => g.items)];
}

function splitHref(href: string): { path: string; query: URLSearchParams } {
  const at = href.indexOf("?");
  return at < 0 ? { path: href, query: new URLSearchParams() } : { path: href.slice(0, at), query: new URLSearchParams(href.slice(at + 1)) };
}

function underPath(pathname: string, path: string) {
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(path + "/");
}

// The path a visitor sees: the client router can report either "/reviewer/review/2041" or "/review/2041" (lib/reviewer/host.ts
// publicPath), and a trailing slash does not matter.
export function viewedPath(pathname: string): string {
  const path = publicPath(pathname);
  return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
}

// The one nav entry to highlight: the longest address the page sits under. Longest wins because some links nest ("My stats" is
// /review/stats, under /review). An entry whose href carries a query (Fulfillers) only counts while the page has those parameters,
// and then beats the plain entry for the same path.
export function activeNavHref(pathname: string, nav: NavModel, search: string | URLSearchParams = ""): string | null {
  const path = viewedPath(pathname);
  const current = typeof search === "string" ? new URLSearchParams(search) : search;
  const scored: { href: string; score: number }[] = [];
  for (const item of navItems(nav)) {
    const { path: own, query } = splitHref(item.href);
    if (underPath(path, own) && [...query].every(([key, value]) => current.get(key) === value)) {
      scored.push({ href: item.href, score: own.length + (query.size > 0 ? 1 : 0) });
    }
    for (const extra of item.also ?? []) if (underPath(path, extra)) scored.push({ href: item.href, score: extra.length + 1 });
  }
  let best: { href: string; score: number } | null = null;
  for (const candidate of scored) if (best === null || candidate.score > best.score) best = candidate;
  return best ? best.href : null;
}

// The review area's own pages, which sit under /review but are not a ship. Anything else directly under /review is a ship's desk.
// nav.test.ts checks this list against the page matrix, so a new page under /review cannot be mistaken for a ship.
export const REVIEW_PAGES = [
  "hardware",
  "reviewed",
  "stats",
  "guidelines",
  "second-pass",
  "proposed-bans",
  "log",
  "audit",
  "history",
  "fraud-reviews",
  "macros",
  "pay",
  "erasure",
  "age-exceptions",
] as const;

// True on a single review: /review/<one ship>. The rail docks as icons there, so the verdict panel keeps its width.
export function isShipDesk(pathname: string): boolean {
  const match = /^\/review\/([^/]+)$/.exec(viewedPath(pathname));
  return match !== null && !(REVIEW_PAGES as readonly string[]).includes(match[1]);
}
