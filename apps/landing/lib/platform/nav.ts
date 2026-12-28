// The participant navigation: eight links in three groups, the same for everyone (brief .ulpi/design/platform-plates.md). Build is what you
// make and how, Crew is other people, Kit is what you get. From 900px they are the rail; below it four of them are the bottom bar
// (PHONE_LINKS) and the rest open under More. Ore, notifications and the account menu (Profile, Ledger, Notifications, Orders,
// Referrals, Settings) sit at the foot of the rail. Explore is a section with its own tab row (EXPLORE_TABS) so Ideas is one step inside.
// Community owns every page under its own address (the tab row on those pages is its own).
// There is no staff group, ever: reviewer and admin pages are a separate site on their own host (see lib/reviewer/host.ts).
export type NavItem = { href: string; label: string };
// `sprite` names a file in public/loadout/sprites. It is decoration: the label says everything.
export type SidebarItem = NavItem & { sprite: string };
export type NavGroup = { label: string; links: readonly SidebarItem[] };

export const SIDEBAR_GROUPS: readonly NavGroup[] = [
  {
    label: "Build",
    links: [
      { href: "/dashboard/projects", label: "Projects", sprite: "equipment-box" },
      { href: "/dashboard/shop/expeditions", label: "Expeditions", sprite: "probe" },
      { href: "/docs/start", label: "Docs", sprite: "document" },
    ],
  },
  {
    label: "Crew",
    links: [
      { href: "/dashboard/explore", label: "Explore", sprite: "board" },
      { href: "/dashboard/community", label: "Community", sprite: "people" },
    ],
  },
  {
    label: "Kit",
    links: [
      { href: "/dashboard/shop", label: "Shop", sprite: "ore-cart-loaded" },
      { href: "/dashboard/orders", label: "Orders", sprite: "parcel" },
      { href: "/dashboard/custom-orders", label: "Custom Orders", sprite: "wrench" },
    ],
  },
];

export const SIDEBAR_LINKS: readonly SidebarItem[] = SIDEBAR_GROUPS.flatMap((group) => group.links);

// The bottom bar on a phone, in this order, before More.
const PHONE_HREFS = ["/dashboard/projects", "/dashboard/explore", "/dashboard/shop", "/dashboard/community"];
export const PHONE_LINKS: readonly SidebarItem[] = PHONE_HREFS.flatMap((href) => SIDEBAR_LINKS.filter((link) => link.href === href));

export const ACCOUNT_MENU: readonly NavItem[] = [
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/dashboard/ledger", label: "Ledger" },
  { href: "/dashboard/notifications", label: "Notifications" },
  { href: "/dashboard/orders", label: "Orders" },
  { href: "/dashboard/referrals", label: "Referrals" },
  { href: "/dashboard/settings", label: "Settings" },
];

// Where the Ore link and the bell lead.
export const LEDGER_HREF = "/dashboard/ledger";
export const NOTIFICATIONS_HREF = "/dashboard/notifications";

// The tab row inside a section. `owns` lists the addresses a tab covers; the longest match wins, so Expeditions (under /dashboard/shop)
// is its own tab and Items is only the rest of the shop. Wishlist is a tab inside Orders (?tab=wishlist), not a route of its own.
export type SectionTab = NavItem & { owns: readonly string[] };

// Builders is Explore itself (the project feed and builder pages). Ideas is the builder idea board: it keeps its own address and
// Explore links to it.
export const EXPLORE_TABS: readonly SectionTab[] = [
  { href: "/dashboard/explore", label: "Builders", owns: ["/dashboard/explore", "/dashboard/builders"] },
  { href: "/dashboard/ideas", label: "Ideas", owns: ["/dashboard/ideas"] },
];

// Pages a link owns beyond its own address. A track page belongs to Projects, a builder page and the idea board to Explore, Orders and
// Expeditions and Orders are links of their own. Docs owns the whole public documentation. The longest matching address wins.
const OWNS: Record<string, readonly string[]> = {
  "/dashboard/projects": ["/dashboard/projects", "/dashboard/tracks"],
  "/dashboard/explore": ["/dashboard/explore", "/dashboard/builders", "/dashboard/ideas"],
  "/dashboard/community": ["/dashboard/community"],
  "/dashboard/shop": ["/dashboard/shop"],
  "/dashboard/shop/expeditions": ["/dashboard/shop/expeditions"],
  "/dashboard/orders": ["/dashboard/orders"],
  "/docs/start": ["/docs"],
};

function under(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(base + "/");
}

function cleanPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

// The sidebar link that is current for a path, or null when no link owns it (Profile, Ledger, Notifications, Referrals, Settings).
export function currentLink(pathname: string): NavItem | null {
  const path = cleanPath(pathname);
  let best: { item: NavItem; size: number } | null = null;
  for (const item of SIDEBAR_LINKS) {
    for (const base of OWNS[item.href] ?? [item.href]) {
      if (under(path, base) && (!best || base.length > best.size)) best = { item, size: base.length };
    }
  }
  return best?.item ?? null;
}

export function isLinkCurrent(pathname: string, href: string): boolean {
  return currentLink(pathname)?.href === href;
}

// The tab that is current inside a section, or null when the path is in none of them.
export function currentTab(tabs: readonly SectionTab[], pathname: string): SectionTab | null {
  const path = cleanPath(pathname);
  let best: { tab: SectionTab; size: number } | null = null;
  for (const tab of tabs) {
    for (const base of tab.owns) {
      if (under(path, base) && (!best || base.length > best.size)) best = { tab, size: base.length };
    }
  }
  return best?.tab ?? null;
}

// Old addresses and where they go. The routes answer these with a permanent redirect.
export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  "/dashboard/expeditions": "/dashboard/shop/expeditions",
};

// The new address for an old one, or null when the path is not an old address. A mission page keeps its id.
export function legacyTarget(pathname: string): string | null {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const direct = LEGACY_REDIRECTS[trimmed];
  if (direct) return direct;
  if (trimmed.startsWith("/dashboard/expeditions/")) return "/dashboard/shop/expeditions/" + trimmed.slice("/dashboard/expeditions/".length);
  return null;
}

// Pages that open bare, with no sidebar and no top bar: the focus tasks. Each has its own back or Close control, one primary action and
// field-level errors (the (focus) route group in app/(platform)/dashboard). A pattern is a list of segments; ":x" matches any one segment.
const BARE_PATTERNS: readonly (readonly string[])[] = [
  ["dashboard", "projects", "new"],
  ["dashboard", "projects", ":id", "ship"],
  ["dashboard", "projects", ":id", "journal", "new"],
  ["dashboard", "projects", ":id", "journal", ":entry", "edit"],
];
export function isBarePath(pathname: string): boolean {
  const parts = cleanPath(pathname).split("/").filter(Boolean);
  return BARE_PATTERNS.some((pattern) => pattern.length === parts.length && pattern.every((part, index) => part.startsWith(":") || part === parts[index]));
}
