import { describe, expect, test } from "bun:test";
import { resolveAccess, STAFF_ROLES, type ReviewerAccess } from "@/lib/reviewer/access";
import { ROUTES, mayOpen } from "@/lib/reviewer/route-matrix";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";
import { activeNavHref, buildNav, hubTabsFor, isShipDesk, navItems, railItems, REVIEW_PAGES, type NavModel } from "./nav";

const link = (href: string, also?: string[]) => ({ href, label: href, glyph: "view" as const, also });

// A slim bar in which one link sits under another (/review/stats under /review), to test which one lights.
const reviewerNav: NavModel = {
  layout: "bar",
  primary: [link("/review/stats"), link("/review"), link("/projects"), link("/tickets")],
  groups: [],
};

describe("activeNavHref", () => {
  test("a nested link wins over the link it sits under", () => {
    expect(activeNavHref("/review/stats", reviewerNav)).toBe("/review/stats");
  });

  test("other pages under a link still highlight it", () => {
    expect(activeNavHref("/review", reviewerNav)).toBe("/review");
    expect(activeNavHref("/review/1000", reviewerNav)).toBe("/review");
    expect(activeNavHref("/tickets", reviewerNav)).toBe("/tickets");
  });

  test("nothing is highlighted on a page with no link", () => {
    expect(activeNavHref("/login", reviewerNav)).toBeNull();
    expect(activeNavHref("/reviewers", reviewerNav)).toBeNull();
  });

  test("the overview only matches the root path", () => {
    const nav: NavModel = { layout: "sidebar", primary: [link("/"), link("/review")], groups: [] };
    expect(activeNavHref("/", nav)).toBe("/");
    expect(activeNavHref("/review", nav)).toBe("/review");
  });

  test("it agrees whether the router reports /reviewer/x or /x", () => {
    for (const [reported, expected] of [
      ["/reviewer/review/stats", "/review/stats"],
      ["/review/stats", "/review/stats"],
      ["/reviewer/review/2041", "/review"],
      ["/review/2041", "/review"],
      ["/reviewer/tickets", "/tickets"],
      ["/reviewer/projects/", "/projects"],
      ["/reviewer", null],
      ["/reviewer/reviewers", null],
    ] as const) {
      expect(activeNavHref(reported, reviewerNav), reported).toBe(expected);
    }
    const owner: NavModel = { layout: "sidebar", primary: [link("/"), link("/review")], groups: [] };
    expect(activeNavHref("/reviewer", owner)).toBe("/");
    expect(activeNavHref("/reviewer/", owner)).toBe("/");
  });

  test("an entry with a query counts only while the page has it, and then beats the plain entry", () => {
    const nav: NavModel = {
      layout: "sidebar",
      primary: [link("/fulfillment")],
      groups: [{ id: "people", label: "People", glyph: "people-3", items: [link("/fulfillment?status=fulfillers", ["/fulfillers"])] }],
    };
    expect(activeNavHref("/fulfillment", nav)).toBe("/fulfillment");
    expect(activeNavHref("/fulfillment", nav, "status=pending")).toBe("/fulfillment");
    expect(activeNavHref("/fulfillment", nav, "?status=fulfillers".slice(1))).toBe("/fulfillment?status=fulfillers");
    expect(activeNavHref("/reviewer/fulfillment", nav, new URLSearchParams("status=fulfillers"))).toBe("/fulfillment?status=fulfillers");
    expect(activeNavHref("/fulfillers/deskcrate", nav)).toBe("/fulfillment?status=fulfillers");
    expect(activeNavHref("/reviewer/fulfillers/deskcrate", nav)).toBe("/fulfillment?status=fulfillers");
  });
});

describe("isShipDesk", () => {
  test("a ship's desk is /review/<ship>, and nothing else under /review", () => {
    expect(isShipDesk("/review/2041")).toBe(true);
    expect(isShipDesk("/reviewer/review/2041")).toBe(true);
    expect(isShipDesk("/review/cm0abc123")).toBe(true);
    for (const page of ["/review", "/review/", "/review/reviewed", "/review/macros", "/review/fraud-reviews", "/review/spot-check", "/review/2041/extra", "/projects/2041", "/reviewers"]) {
      expect(isShipDesk(page), page).toBe(false);
    }
  });

  test("REVIEW_PAGES is the matrix's static pages under /review", () => {
    const fromMatrix = ROUTES.filter((route) => route.kind === "page" && /^\/review\/[^/[]+$/.test(route.path)).map((route) => route.path.slice("/review/".length));
    expect<string[]>([...REVIEW_PAGES].sort()).toEqual(fromMatrix.sort());
  });
});

// ---- Who sees which links ----

const OWNERS = ["owner@loadout.test"];
const toAdmin = (access: ReviewerAccess): AdminAccess => ({ ...access, session: { slackId: "x", personId: "p1", name: "X" } });

// The nav before the sidebar, copied here on purpose (not imported) so the new model is compared with what it replaced: the same
// role filtering, link for link. A change to the rules shows up as a failure here, not as a quiet new link. The one change since:
// a reviewer's "My stats" link left the bar (21 Dec 2026), because it is the Stats tab of Review, where they now land.
function legacyHrefs(access: ReviewerAccess): string[] {
  const owner = access.isOwner;
  const reviewer = owner || access.isReviewer;
  const links: [boolean, string][] = [
    [owner, "/"],
    [reviewer, "/review"],
    [!reviewer && access.canFraudReview, "/review/fraud-reviews"],
    [reviewer, "/projects"],
    [owner, "/players"],
    [!owner && access.isHelper, "/tickets"],
    [!owner && access.isFulfiller, "/fulfillment"],
    [owner && access.isHelper, "/tickets"],
    [owner && access.isFulfiller, "/fulfillment"],
    // The moderator role added the Moderation hub (its three tabs) to a non-owner's bar.
    ...["/reports", "/violations", "/bans"].map((href): [boolean, string] => [!owner && access.isModerator, href]),
    ...["/fulfillment/custom", "/fulfillment/grants", "/shop", "/events", "/show-n-tell", "/community-goals", "/ideas", "/forms", "/reviewers", "/admins", "/reports", "/violations", "/bans", "/notify", "/budget"].map(
      (href): [boolean, string] => [owner, href],
    ),
  ];
  return [...new Set(links.filter(([show]) => show).map(([, href]) => href))];
}

// The pages the sidebar added for owners, each with the gate its page already has (owner), and nothing else.
const ADDED_FOR_OWNERS = [
  "/fulfillers",
  "/news",
  "/ore",
  "/program-stats",
  "/review/macros",
  "/review/fields",
  "/review/pay",
  "/review/age-exceptions",
];

const hrefsOf = (access: ReviewerAccess) => navItems(buildNav(toAdmin(access))).map((item) => item.href);
const pathOf = (href: string) => href.split("?")[0];

function everyAccess(): { name: string; access: ReviewerAccess }[] {
  const out: { name: string; access: ReviewerAccess }[] = [];
  for (const owner of [false, true]) {
    for (let mask = 0; mask < 1 << STAFF_ROLES.length; mask++) {
      const roles = STAFF_ROLES.filter((_, index) => mask & (1 << index));
      const email = owner ? OWNERS[0] : "person@loadout.test";
      const access = resolveAccess({ id: email, email }, { ownerEmails: OWNERS, roles, secondPassEmails: [] });
      if (access) out.push({ name: `${owner ? "owner" : "person"} with ${roles.join("+") || "no grants"}`, access });
    }
  }
  return out;
}

describe("the nav offers each role exactly what it did, plus the new owner pages", () => {
  const everyone = everyAccess();

  test("every combination of grants is covered", () => {
    // 2^12 grant subsets, with and without the owner email; combinations that resolve to no access have no nav and are skipped.
    expect(everyone.length).toBeGreaterThan(1500);
  });

  test("a person who is not an owner sees exactly the links they saw before", () => {
    for (const { name, access } of everyone) {
      if (access.isOwner) continue;
      expect([...hrefsOf(access)].sort(), name).toEqual([...legacyHrefs(access)].sort());
    }
  });

  test("an owner sees the old links plus only the new owner pages", () => {
    for (const { name, access } of everyone) {
      if (!access.isOwner) continue;
      expect([...hrefsOf(access)].sort(), name).toEqual([...legacyHrefs(access), ...ADDED_FOR_OWNERS].sort());
    }
  });

  test("every link is a page the viewer may open, and none appears twice", () => {
    for (const { name, access } of everyone) {
      const hrefs = hrefsOf(access);
      expect(new Set(hrefs).size, `${name}: a link appears twice`).toBe(hrefs.length);
      for (const href of hrefs) {
        const route = ROUTES.find((entry) => entry.kind === "page" && entry.path === pathOf(href));
        expect(route, `${name}: ${href} has no page in the matrix`).toBeDefined();
        expect(mayOpen(access, route!), `${name} is offered ${href} but may not open it`).toBe(true);
      }
    }
  });

  test("the rail is for owners; everyone else gets the slim bar and no groups", () => {
    for (const { name, access } of everyone) {
      const nav = buildNav(toAdmin(access));
      expect(nav.layout, name).toBe(access.isOwner ? "sidebar" : "bar");
      if (!access.isOwner) expect(nav.groups, name).toEqual([]);
      expect(nav.primary.length, name).toBeGreaterThan(0);
      // Five desks and the moderator's hub: a person holding every role sees six links, still one bar.
      if (!access.isOwner) expect(nav.primary.length, `${name} has a slim bar of 1 to 6`).toBeLessThanOrEqual(6);
    }
  });

  test("the new owner pages are in the owner's groups and nobody else's", () => {
    for (const { name, access } of everyone) {
      const hrefs = new Set(hrefsOf(access));
      for (const href of ADDED_FOR_OWNERS) expect(hrefs.has(href), `${name} ${href}`).toBe(access.isOwner);
    }
  });

  test("the superadmin page and the old /stats address are not linked", () => {
    for (const { access } of everyone) {
      const hrefs = hrefsOf(access);
      expect(hrefs).not.toContain("/superadmin");
      expect(hrefs).not.toContain("/stats");
    }
  });

  // The named roles, spelled out so a reader can see the expected sets without running the oracle.
  const by = (roles: string[], owner = false) => {
    const email = owner ? OWNERS[0] : "person@loadout.test";
    const access = resolveAccess({ id: email, email }, { ownerEmails: OWNERS, roles, secondPassEmails: [] });
    if (!access) throw new Error("no access");
    return access;
  };
  const labels = (access: ReviewerAccess) => buildNav(toAdmin(access)).primary.map((item) => item.label);

  test("the slim bar of each role", () => {
    expect(labels(by(["reviewer"]))).toEqual(["Review", "Projects"]);
    expect(labels(by(["reviewer", "second_pass"]))).toEqual(["Review", "Projects"]);
    expect(labels(by(["reviewer", "reviewer_hardware_only"]))).toEqual(["Review", "Projects"]);
    expect(labels(by(["reviewer", "reviewer_software_only"]))).toEqual(["Review", "Projects"]);
    expect(labels(by(["fraud_review"]))).toEqual(["Fraud reviews"]);
    expect(labels(by(["helper"]))).toEqual(["Tickets"]);
    expect(labels(by(["fulfiller"]))).toEqual(["Fulfilment"]);
    expect(labels(by(["reviewer", "helper"]))).toEqual(["Review", "Projects", "Tickets"]);
    expect(labels(by(["helper", "fulfiller"]))).toEqual(["Tickets", "Fulfilment"]);
    expect(labels(by(["moderator"]))).toEqual(["Moderation"]);
    expect(labels(by(["fulfilment_lead"]))).toEqual(["Fulfilment"]);
    expect(labels(by(["reviewer", "moderator"]))).toEqual(["Review", "Projects", "Moderation"]);
  });

  test("a moderator's bar is the Moderation hub, with its pages as tabs", () => {
    const nav = buildNav(toAdmin(by(["moderator"])));
    expect(hrefsOf(by(["moderator"]))).toEqual(["/reports", "/violations", "/bans"]);
    expect(hubTabsFor("/bans", nav)?.hub.label).toBe("Moderation");
    expect(activeNavHref("/reports/312", nav)).toBe("/reports");
  });

  test("a fulfilment lead sees the desk alone, like a fulfiller", () => {
    expect(hrefsOf(by(["fulfilment_lead"]))).toEqual(["/fulfillment"]);
  });

  test("the integrity-only reviewer is offered one link, the page they can open", () => {
    expect(hrefsOf(by(["fraud_review"]))).toEqual(["/review/fraud-reviews"]);
  });

  test("the owner's rail", () => {
    const owner = buildNav(toAdmin(by([], true)));
    expect(owner.primary.map((item) => item.label)).toEqual(["Overview", "Review", "Projects", "Tickets", "Forms", "Fulfilment"]);
    expect(owner.groups.map((group) => group.label)).toEqual(["People", "Programme"]);
    // Related pages share one rail link and show as tabs on each page: 13 rail links in all.
    expect(railItems(owner).map((item) => item.label)).toEqual([
      "Overview", "Review", "Projects", "Tickets", "Forms", "Fulfilment",
      "Builders", "Team & roles",
      "Moderation", "Community", "Money", "Program stats", "Review settings",
    ]);
    // The no-review marker takes reviewing from an owner but not their menu, as before.
    expect(buildNav(toAdmin(by(["no_review"], true))).primary.map((item) => item.label)).toEqual(["Overview", "Review", "Projects", "Tickets", "Forms", "Fulfilment"]);
  });

  test("no group or link is empty, and every group has an id", () => {
    const owner = buildNav(toAdmin(by([], true)));
    expect(new Set(owner.groups.map((group) => group.id)).size).toBe(owner.groups.length);
    for (const group of owner.groups) expect(group.items.length, group.label).toBeGreaterThan(0);
  });
});

describe("hubs and their tabs", () => {
  const owner = () => {
    const access = resolveAccess({ id: OWNERS[0], email: OWNERS[0] }, { ownerEmails: OWNERS, roles: [], secondPassEmails: [] });
    if (!access) throw new Error("no access");
    return buildNav(toAdmin(access));
  };

  test("a tab page shows its hub's strip with the tab marked, and lights the hub in the rail", () => {
    const nav = owner();
    const shop = hubTabsFor("/shop", nav);
    expect(shop?.hub.label).toBe("Fulfilment");
    expect(shop?.tabs.map((tab) => tab.label)).toEqual(["Orders", "Custom requests", "Grants", "Shop", "Fulfillers"]);
    expect(hubTabsFor("/fulfillment/grants", nav)?.active).toBe("/fulfillment/grants");
    expect(shop?.active).toBe("/shop");
    expect(hubTabsFor("/fulfillment/lo-1101", nav)?.active).toBe("/fulfillment");
    expect(hubTabsFor("/bans", nav)?.hub.label).toBe("Moderation");
    // Ideas are moderated, so they are a Moderation tab and not a Community one (owner decision, 21 Dec 2026).
    expect(hubTabsFor("/ideas", nav)?.tabs.map((tab) => tab.label)).toEqual(["Reports", "Violations", "Bans", "Ideas"]);
    expect(activeNavHref("/ideas", nav)).toBe("/reports");
    expect(hubTabsFor("/events", nav)?.tabs.map((tab) => tab.label)).not.toContain("Ideas");
    expect(activeNavHref("/violations", nav)).toBe("/reports");
    expect(activeNavHref("/news", nav)).toBe("/events");
    expect(activeNavHref("/notify", nav)).toBe("/events");
    expect(activeNavHref("/ore", nav)).toBe("/budget");
    expect(activeNavHref("/review/pay", nav)).toBe("/budget");
    expect(activeNavHref("/review/age-exceptions", nav)).toBe("/players");
    expect(activeNavHref("/reviewers/abc", nav)).toBe("/admins");
    expect(activeNavHref("/referrals", nav)).toBe("/program-stats");
    expect(activeNavHref("/fulfillers/abc", nav)).toBe("/fulfillment");
    expect(activeNavHref("/fulfillment/lo-1101", nav)).toBe("/fulfillment");
  });

  test("Review settings draws its own strip, and a page outside a hub has none", () => {
    const nav = owner();
    expect(hubTabsFor("/review/fields", nav)).toBeNull();
    expect(activeNavHref("/review/fields", nav)).toBe("/review/macros");
    expect(hubTabsFor("/players", nav)?.tabs.map((tab) => tab.label)).toEqual(["Builders", "Age exceptions"]);
  });

  test("a tab with nothing to work on is left out", () => {
    const access = resolveAccess({ id: OWNERS[0], email: OWNERS[0] }, { ownerEmails: OWNERS, roles: [], secondPassEmails: [] });
    if (!access) throw new Error("no access");
    const hrefs = navItems(buildNav(toAdmin(access), { showNTell: false, customRequests: false })).map((item) => item.href);
    expect(hrefs).not.toContain("/show-n-tell");
    expect(hrefs).not.toContain("/fulfillment/custom");
    expect(hrefs).toContain("/fulfillment/grants");
  });

  test("a fulfiller sees the desk alone: a plain link and no tab strip", () => {
    const access = resolveAccess({ id: "person@loadout.test", email: "person@loadout.test" }, { ownerEmails: OWNERS, roles: ["fulfiller"], secondPassEmails: [] });
    if (!access) throw new Error("no access");
    const nav = buildNav(toAdmin(access));
    expect(nav.primary.map((item) => item.tabs)).toEqual([undefined]);
    expect(hubTabsFor("/fulfillment", nav)).toBeNull();
  });
});
