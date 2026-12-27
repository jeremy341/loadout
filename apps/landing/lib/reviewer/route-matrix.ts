// The reviewer site's route matrix: every page and every API route, with the access it enforces. This is the one list the role
// model is checked against. lib/reviewer/route-matrix.test.ts reads the real page and route files and fails when:
//   - a page or route file exists that is not listed here (a new route must state who may open it),
//   - a listed file no longer exists,
//   - the file's own guard call (requirePage / requireAccess / reviewApi / guardedRoute) disagrees with `guard`,
//   - a page has no guard at all.
// The browser sweep (scratchpad role-sweep) requests every entry as every role and compares with `access`.
//
// Two columns, because Pixl does some of its checks inside the page:
//   guard  what the page's own requirePage(...) asks for.
//   access who actually gets the page. Often the same. A page such as Spot check asks for a reviewer and then sends a reviewer who
//          is not a final reviewer back to /review; `access` is the stricter one and `inPage` says how the page enforces it.
// Someone with a role who fails `access` is redirected to their own landing page (landingFor), except where `inPage` sends them to /review.
// Someone with no role at all (a builder, nobody signed in) gets the plain 404 on every entry, pages and APIs alike.
import { satisfies, type Requirement, type ReviewerAccess } from "./access";

export type GuardArg =
  | "owner"
  | "reviewer"
  | "staff"
  | "helper"
  | "fulfiller"
  | "moderator"
  | { review: "second_pass" }
  | { review: "fraud" };

export type RouteEntry = {
  /** The browser address on the review host (the proxy maps review.<host>/x to /reviewer/x). */
  path: string;
  kind: "page" | "api";
  /** The source file, relative to apps/landing. */
  file: string;
  /** What the file's own guard call asks for. */
  guard: GuardArg;
  /** Who actually gets the page or the data. */
  access: Requirement;
  /** How the page narrows the guard, when `access` is stricter than `guard`. */
  inPage?: string;
  /** An address with real sample ids, for the browser sweep, where `path` has brackets. */
  sample?: string;
  /** Allowed roles are redirected here, before or during page streaming. */
  redirectsTo?: string;
  /** API routes only: the HTTP method the sweep uses (default GET). */
  method?: "GET" | "POST";
  /** API routes only: what a person who holds a role but not this one gets (default 403, as Pixl). The tickets routes answer 404. */
  denied?: 403 | 404;
};

const P = "app/(reviewer)/reviewer/";
const page = (path: string, file: string, guard: GuardArg, access: Requirement = guard, extra: Partial<RouteEntry> = {}): RouteEntry => ({
  path,
  kind: "page",
  file: `${P}${file}`,
  guard,
  access,
  ...extra,
});
const api = (path: string, file: string, guard: GuardArg, extra: Partial<RouteEntry> = {}): RouteEntry => ({ path, kind: "api", file: `app/api/${file}`, guard, access: guard, ...extra });

const FINAL = { review: "second_pass" } as const;
const FRAUD = { review: "fraud" } as const;

export const ROUTES: readonly RouteEntry[] = [
  // The Overview is the owner's. Everyone else is sent to their own landing page (a reviewer to the queue).
  page("/", "page.tsx", "staff", "owner", { inPage: "redirects every non-owner to their landing page" }),
  page("/settings", "settings/page.tsx", "staff"),
  // Every role makes its own MCP tokens here (Pixl's /mcp page); a token can never do more than its owner's role.
  page("/mcp", "mcp/page.tsx", "staff"),
  // Superadmin bootstrap: reviewer-reachable (the reviewer layout already 404s anyone with no staff role),
  // and the page itself is a 404 while LOADOUT_SUPERADMIN_BOOTSTRAP_SECRET is unset (lib/platform bootstrap).
  page("/superadmin", "superadmin/page.tsx", "reviewer"),

  // Review area (Pixl's review tabs). Old addresses that only point elsewhere (/review/hardware, /review/second-pass,
  // /review/history, /stats) have no page: the proxy redirects them (movedTo in lib/reviewer/host.ts).
  page("/review", "review/(tabs)/page.tsx", "reviewer", "reviewer", { inPage: "lists only the viewer's queue (kind)" }),
  page("/review/my-desk", "review/(tabs)/my-desk/page.tsx", "reviewer"),
  page("/review/reviewed", "review/(tabs)/reviewed/page.tsx", "reviewer"),
  page("/review/proposed-bans", "review/(tabs)/proposed-bans/page.tsx", "reviewer", "owner", { inPage: "owner, else redirect to /review" }),
  page("/review/log", "review/(tabs)/log/page.tsx", "reviewer", "owner", { inPage: "owner, else redirect to /review" }),
  page("/review/audit", "review/(tabs)/audit/page.tsx", "reviewer", "owner", { inPage: "owner, else redirect to /review" }),
  page("/review/stats", "review/(tabs)/stats/page.tsx", "reviewer"),
  page("/review/ending-score", "review/(tabs)/ending-score/page.tsx", "reviewer"),
  page("/review/guidelines", "review/(tabs)/guidelines/page.tsx", "reviewer"),
  page("/review/spot-check", "review/(tabs)/spot-check/page.tsx", "reviewer", FINAL, { inPage: "owner or final reviewer, else redirect to /review" }),
  page("/review/fraud-reviews", "review/(tabs)/fraud-reviews/page.tsx", FRAUD),
  page("/review/[id]", "review/[id]/page.tsx", "reviewer", "reviewer", {
    sample: "/review/2041",
    inPage: "404 for a ship outside the viewer's queue, for integrity and second-pass stages without the integrity tab, and for a queue page they may not open",
  }),
  page("/review/macros", "review/macros/page.tsx", "owner"),
  page("/review/fields", "review/fields/page.tsx", "owner"),
  page("/review/pay", "review/pay/page.tsx", "owner"),
  page("/review/age-exceptions", "review/age-exceptions/page.tsx", "owner"),

  // Projects: a reviewer reads them; a ship of the other queue is hidden from a one-queue reviewer.
  page("/projects", "projects/page.tsx", "reviewer"),
  page("/projects/[id]", "projects/[id]/page.tsx", "reviewer", "reviewer", { sample: "/projects/2041" }),

  // Custom Orders have no pages of their own: a request opens on the fulfilment desk (/fulfillment/[ref]), and only owners quote,
  // ask for changes or decline it (owner decision, 21 Dec 2026), with every write audited.

  // Owner pages.
  page("/players", "players/page.tsx", "owner"),
  page("/players/[id]", "players/[id]/page.tsx", "owner", "owner", { sample: "/players/u-kestrel42" }),
  page("/reviewers", "reviewers/page.tsx", "owner"),
  page("/reviewers/[id]", "reviewers/[id]/page.tsx", "owner", "owner", { sample: "/reviewers/tamsin" }),
  page("/admins", "admins/page.tsx", "owner"),
  page("/fulfillers", "fulfillers/page.tsx", "owner"),
  page("/fulfillers/[id]", "fulfillers/[id]/page.tsx", "owner", "owner", { sample: "/fulfillers/u-kestrel42" }),
  page("/fulfillment/grants", "fulfillment/grants/page.tsx", "owner"),
  page("/fulfillment/custom", "fulfillment/custom/page.tsx", "owner"),
  // Moderation: moderators and owners. Confirming, rejecting and lifting a ban are owner-only inside the Bans page and its actions.
  page("/reports", "reports/page.tsx", "moderator"),
  page("/reports/[id]", "reports/[id]/page.tsx", "moderator", "moderator", { sample: "/reports/312" }),
  page("/violations", "violations/page.tsx", "moderator"),
  page("/bans", "bans/page.tsx", "moderator"),
  page("/ideas", "ideas/page.tsx", "owner"),
  page("/notify", "notify/page.tsx", "owner"),
  page("/news", "news/page.tsx", "owner"),
  page("/forms", "forms/page.tsx", "owner"),
  page("/budget", "budget/page.tsx", "owner"),
  page("/ore", "ore/page.tsx", "owner"),
  page("/program-stats", "program-stats/page.tsx", "owner"),
  page("/shop", "shop/page.tsx", "owner"),
  page("/operations", "operations/page.tsx", "owner"),
  page("/events", "events/page.tsx", "owner"),
  page("/referrals", "referrals/page.tsx", "owner"),
  page("/community-goals", "community-goals/page.tsx", "owner"),
  page("/show-n-tell", "show-n-tell/page.tsx", "owner"),

  // Queues of the helper and the fulfiller (a fulfilment lead is a fulfiller; the lead steps are actions on the desk). Owners pass
  // every gate.
  page("/tickets", "tickets/page.tsx", "helper"),
  page("/fulfillment", "fulfillment/page.tsx", "fulfiller", "fulfiller", { inPage: "the fulfiller filter is the owner's (parseDeskFilters)" }),
  page("/fulfillment/airbridge-preview", "fulfillment/airbridge-preview/page.tsx", "fulfiller"),
  page("/fulfillment/label/[ref]", "fulfillment/label/[ref]/page.tsx", "fulfiller", "fulfiller", { sample: "/fulfillment/label/lo-1101", inPage: "404 unless the viewer may see the order's address: the fulfiller who claimed it, or an owner" }),
  page("/fulfillment/[ref]", "fulfillment/[ref]/page.tsx", "fulfiller", "fulfiller", { sample: "/fulfillment/lo-1101", inPage: "the address and label link only for the fulfiller who claimed the order, or an owner; Custom Order decisions for owners only" }),

  // JSON endpoints the review components call. Plain 404 without a role, 403 with a role that is not enough.
  api("/api/review/pending", "review/pending/route.ts", "reviewer"),
  api("/api/projects/export", "projects/export/route.ts", "owner"),
  api("/api/grants/export", "grants/export/route.ts", "owner"),
  api("/api/ore/export", "ore/export/route.ts", "owner"),
  api("/api/projects/[id]/commits", "projects/[id]/commits/route.ts", "reviewer", { sample: "/api/projects/2041/commits" }),
  api("/api/projects/[id]/commits/[sha]", "projects/[id]/commits/[sha]/route.ts", "reviewer", { sample: "/api/projects/2041/commits/abc1234" }),
  api("/api/projects/[id]/journal-photos/[photo]", "projects/[id]/journal-photos/[photo]/route.ts", "reviewer", { sample: "/api/projects/2041/journal-photos/none" }),
  api("/api/projects/[id]/readme", "projects/[id]/readme/route.ts", "reviewer", { sample: "/api/projects/2041/readme" }),
  api("/api/projects/[id]/note-images/[file]", "projects/[id]/note-images/[file]/route.ts", "reviewer", { sample: "/api/projects/100001/note-images/abc.png" }),
  api("/api/search", "search/route.ts", "staff", { sample: "/api/search?q=ke" }),
  // The tickets endpoints use helperOnly (reviewer-dash/lib/ticketsApi.ts): helpers and owners, else a plain 404 for everyone else.
  api("/api/tickets", "tickets/route.ts", "helper", { denied: 404 }),
  api("/api/tickets/[ts]/thread", "tickets/[ts]/thread/route.ts", "helper", { sample: "/api/tickets/1794759095.100006/thread", denied: 404 }),
  api("/api/tickets/[ts]/reply", "tickets/[ts]/reply/route.ts", "helper", { sample: "/api/tickets/1794759095.100006/reply", method: "POST", denied: 404 }),
  api("/api/tickets/[ts]/resolve", "tickets/[ts]/resolve/route.ts", "helper", { sample: "/api/tickets/1794759095.100006/resolve", method: "POST", denied: 404 }),
];

export function routeFor(path: string): RouteEntry | undefined {
  return ROUTES.find((route) => route.path === path);
}

// Whether a viewer gets the entry (a role-holder who does not is redirected to their landing page; a person without a role gets 404).
export function mayOpen(access: ReviewerAccess | null, route: RouteEntry): boolean {
  return access !== null && satisfies(access, route.access);
}
