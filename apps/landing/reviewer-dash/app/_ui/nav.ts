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
  // A hub: the pages that share this one sidebar link and show as tabs under the head of each of them (HubTabs.tsx). The hub's own
  // href is the first tab. The sidebar shows the hub alone; search and the g shortcuts still list every tab (navItems).
  tabs?: NavItem[];
  // The hub's pages draw their own tab strip (Review settings' header), so the layout adds none.
  ownTabStrip?: boolean;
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

// A hub with tabs. One tab is no strip, so a hub the viewer sees only one page of is a plain link.
function hub(item: NavItem, tabs: NavItem[]): NavItem {
  return tabs.length > 1 ? { ...item, tabs } : item;
}

// Role-filtered nav. Each page still re-checks with requirePage(); this only decides what's worth showing, and every entry uses the
// gate its page already has (lib/reviewer/route-matrix.ts lists them, and nav.test.ts checks the two agree).
export function buildNav(access: AdminAccess): NavModel {
  const owner = access.isOwner;
  const reviewer = owner || access.isReviewer;
  // One Moderation hub: in the owner's Programme group, and in a moderator's bar.
  const moderation = hub({ href: "/reports", label: "Moderation", glyph: "private" }, [
    { href: "/reports", label: "Reports", glyph: "message-exclamation" },
    { href: "/violations", label: "Violations", glyph: "message" },
    { href: "/bans", label: "Bans", glyph: "private" },
  ]);

  const primary = pick([
    [owner, { href: "/", label: "Overview", glyph: "dashboard-meter" }],
    [reviewer, { href: "/review", label: "Review", glyph: "view" }],
    [!reviewer && access.canFraudReview, { href: "/review/fraud-reviews", label: "Fraud reviews", glyph: "view" }],
    [reviewer, { href: "/projects", label: "Projects", glyph: "rep" }],
    [owner || access.isHelper, { href: "/tickets", label: "Tickets", glyph: "support" }],
    // The shop and the fulfiller roster are owners' tabs of Fulfilment; a fulfiller (and a fulfilment lead, whose extra steps are on
    // the desk itself) has the desk alone, so no tab strip.
    [owner || access.isFulfiller, hub({ href: "/fulfillment", label: "Fulfilment", glyph: "package" }, pick([
      [true, { href: "/fulfillment", label: "Orders", glyph: "package" }],
      [owner, { href: "/fulfillment/grants", label: "Grants", glyph: "payment" }],
      [owner, { href: "/shop", label: "Shop", glyph: "bag" }],
      [owner, { href: "/shop-detail", label: "Item details", glyph: "search" }],
      [owner, { href: "/fulfillers", label: "Fulfillers", glyph: "person" }],
    ]))],
    // The owner also has the shop, grants and fulfillers straight in the rail; they stay tabs of Fulfilment too.
    [owner, { href: "/shop", label: "Shop", glyph: "bag", also: ["/shop-detail"] }],
    [owner, { href: "/fulfillment/grants", label: "Grants", glyph: "payment" }],
    [owner, { href: "/fulfillers", label: "Fulfillers", glyph: "person" }],
    [!owner && access.isModerator, moderation],
  ]);

  // Grouped by what the page is for. Every link is a page that exists on this site. Only owners have groups. Related pages share one
  // link and show as tabs on each page (owner decision, 21 Dec 2026), so the rail stays short.
  const all: NavGroup[] = [
    {
      id: "people",
      label: "People",
      glyph: "people-3",
      items: pick([
        [owner, { href: "/players", label: "Builders", glyph: "people-3" }],
        [owner, { href: "/reviewers", label: "Reviewers", glyph: "checkmark" }],
        [owner, { href: "/admins", label: "Team & roles", glyph: "person" }],
        [owner, { href: "/notify", label: "Notify", glyph: "notification" }],
      ]),
    },
    {
      id: "programme",
      label: "Programme",
      glyph: "bank",
      items: pick([
        // Ideas are moderated (remove and restore), so owners see them with the other moderation queues (owner decision, 21 Dec 2026).
        // A moderator's hub stays Reports, Violations and Bans: Ideas is an owner page.
        [owner, hub(moderation, [...(moderation.tabs ?? []), { href: "/ideas", label: "Ideas", glyph: "idea" }])],
        [owner, hub({ href: "/events", label: "Community", glyph: "explore" }, [
          { href: "/events", label: "Events", glyph: "explore" },
          { href: "/show-n-tell", label: "Show & Tell", glyph: "photo" },
          { href: "/community-goals", label: "Community goals", glyph: "rep" },
          { href: "/forms", label: "Forms", glyph: "list" },
          { href: "/news", label: "News", glyph: "post" },
          { href: "/referrals", label: "Referrals", glyph: "member-add" },
        ])],
        [owner, { href: "/operations", label: "Operations", glyph: "clock" }],
        [owner, { href: "/budget", label: "Budget", glyph: "payment" }],
        [owner, { ...hub({ href: "/review/macros", label: "Review settings", glyph: "settings" }, [
          { href: "/review/macros", label: "Review macros", glyph: "docs" },
          { href: "/review/fields", label: "Review fields", glyph: "checkbox" },
          { href: "/review/pay", label: "Pay and perks", glyph: "payment" },
          { href: "/review/erasure", label: "Erasure", glyph: "delete" },
          { href: "/review/age-exceptions", label: "Age exceptions", glyph: "important" },
        ]), ownTabStrip: true }],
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

// The links the rail and the bar show: hubs, not their tabs.
export function railItems(nav: NavModel): NavItem[] {
  return [...nav.primary, ...nav.groups.flatMap((g) => g.items)];
}

// Every page the nav offers, tabs included, once each: what search, the g shortcuts and the tests read.
export function navItems(nav: NavModel): NavItem[] {
  const seen = new Set<string>();
  return railItems(nav).flatMap((item) => [item, ...(item.tabs ?? [])]).filter((item) => !seen.has(item.href) && seen.add(item.href));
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

// The one nav entry to highlight: the longest address the page sits under. Longest wins because some links nest ("Review settings"
// is /review/macros, under /review). An entry whose href carries a query (Fulfillers) only counts while the page has those parameters,
// and then beats the plain entry for the same path.
export function activeNavHref(pathname: string, nav: NavModel, search: string | URLSearchParams = ""): string | null {
  const path = viewedPath(pathname);
  const current = typeof search === "string" ? new URLSearchParams(search) : search;
  // direct: the link's own address, which beats a hub's tab for the same page.
  const scored: { href: string; score: number; direct: boolean }[] = [];
  // A hub lights for any of its tabs, since the rail shows the hub and not the tab.
  for (const item of railItems(nav)) {
    for (const target of [item, ...(item.tabs ?? [])]) {
      const { path: own, query } = splitHref(target.href);
      if (underPath(path, own) && [...query].every(([key, value]) => current.get(key) === value)) {
        scored.push({ href: item.href, score: own.length + (query.size > 0 ? 1 : 0), direct: target === item });
      }
      for (const extra of target.also ?? []) if (underPath(path, extra)) scored.push({ href: item.href, score: extra.length + 1, direct: target === item });
    }
  }
  let best: (typeof scored)[number] | null = null;
  for (const candidate of scored) if (best === null || candidate.score > best.score || (candidate.score === best.score && candidate.direct && !best.direct)) best = candidate;
  return best ? best.href : null;
}

// The tab strip for the page being viewed: the hub it belongs to and the tab to mark, or null outside a hub (or in one that draws its
// own strip). The longest tab address wins, as in activeNavHref.
export function hubTabsFor(pathname: string, nav: NavModel): { hub: NavItem; tabs: NavItem[]; active: string } | null {
  const path = viewedPath(pathname);
  const hubs = railItems(nav).filter((item) => item.tabs && !item.ownTabStrip);
  const hits = hubs.flatMap((hub) => (hub.tabs ?? []).map((tab) => ({ hub, tab, own: splitHref(tab.href).path })));
  const best = hits.filter((hit) => underPath(path, hit.own)).sort((a, b) => b.own.length - a.own.length)[0];
  return best ? { hub: best.hub, tabs: best.hub.tabs ?? [], active: best.tab.href } : null;
}

// The review area's own pages, which sit under /review but are not a ship. Anything else directly under /review is a ship's desk.
// nav.test.ts checks this list against the page matrix, so a new page under /review cannot be mistaken for a ship.
export const REVIEW_PAGES = [
  "reviewed",
  "stats",
  "ending-score",
  "guidelines",
  "fraud-reviews",
  "proposed-bans",
  "spot-check",
  "log",
  "audit",
  "macros",
  "fields",
  "pay",
  "erasure",
  "age-exceptions",
] as const;

// True on a single review: /review/<one ship>. The rail docks as icons there, so the verdict panel keeps its width.
export function isShipDesk(pathname: string): boolean {
  const match = /^\/review\/([^/]+)$/.exec(viewedPath(pathname));
  return match !== null && !(REVIEW_PAGES as readonly string[]).includes(match[1]);
}
