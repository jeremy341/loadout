import { describe, expect, test } from "bun:test";
import { resolveAccess, STAFF_ROLES, type ReviewerAccess } from "@/lib/reviewer/access";
import { ROUTES, mayOpen } from "@/lib/reviewer/route-matrix";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";
import { activeNavHref, buildNav, isShipDesk, navItems, REVIEW_PAGES, type NavModel } from "./nav";

const link = (href: string, also?: string[]) => ({ href, label: href, glyph: "view" as const, also });

// What a reviewer who isn't an owner sees.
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
    for (const page of ["/review", "/review/", "/review/reviewed", "/review/macros", "/review/fraud-reviews", "/review/hardware", "/review/second-pass", "/review/2041/extra", "/projects/2041", "/reviewers"]) {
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
// role filtering, link for link. A change to the rules shows up as a failure here, not as a quiet new link.
function legacyHrefs(access: ReviewerAccess): string[] {
  const owner = access.isOwner;
  const reviewer = owner || access.isReviewer;
  const links: [boolean, string][] = [
    [owner, "/"],
    [!owner && access.isReviewer, "/review/stats"],
    [reviewer, "/review"],
    [!reviewer && access.canFraudReview, "/review/fraud-reviews"],
    [reviewer, "/projects"],
    [owner, "/players"],
    [!owner && access.isHelper, "/tickets"],
    [!owner && access.isFulfiller, "/fulfillment"],
    [owner && access.isHelper, "/tickets"],
    [owner && access.isFulfiller, "/fulfillment"],
    ...["/shop", "/shop-detail", "/events", "/show-n-tell", "/community-goals", "/referrals", "/ideas", "/forms", "/reviewers", "/admins", "/reports", "/violations", "/bans", "/notify", "/budget"].map(
      (href): [boolean, string] => [owner, href],
    ),
  ];
  return [...new Set(links.filter(([show]) => show).map(([, href]) => href))];
}

// The pages the sidebar added for owners, each with the gate its page already has (owner), and nothing else.
const ADDED_FOR_OWNERS = [
  "/fulfillment?status=fulfillers",
  "/news",
  "/operations",
  "/review/macros",
  "/review/pay",
  "/review/erasure",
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
    // 2^11 grant subsets, with and without the owner email; combinations that resolve to no access have no nav and are skipped.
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
      if (!access.isOwner) expect(nav.primary.length, `${name} has a slim bar of 1 to 5`).toBeLessThanOrEqual(5);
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
    expect(labels(by(["reviewer"]))).toEqual(["My stats", "Review", "Projects"]);
    expect(labels(by(["reviewer", "second_pass"]))).toEqual(["My stats", "Review", "Projects"]);
    expect(labels(by(["reviewer", "reviewer_hardware_only"]))).toEqual(["My stats", "Review", "Projects"]);
    expect(labels(by(["reviewer", "reviewer_software_only"]))).toEqual(["My stats", "Review", "Projects"]);
    expect(labels(by(["fraud_review"]))).toEqual(["Integrity reviews"]);
    expect(labels(by(["helper"]))).toEqual(["Tickets"]);
    expect(labels(by(["fulfiller"]))).toEqual(["Fulfillment"]);
    expect(labels(by(["reviewer", "helper"]))).toEqual(["My stats", "Review", "Projects", "Tickets"]);
    expect(labels(by(["helper", "fulfiller"]))).toEqual(["Tickets", "Fulfillment"]);
  });

  test("the integrity-only reviewer is offered one link, the page they can open", () => {
    expect(hrefsOf(by(["fraud_review"]))).toEqual(["/review/fraud-reviews"]);
  });

  test("the owner's rail", () => {
    const owner = buildNav(toAdmin(by([], true)));
    expect(owner.primary.map((item) => item.label)).toEqual(["Overview", "Review", "Projects", "Tickets", "Fulfillment"]);
    expect(owner.groups.map((group) => group.label)).toEqual(["People", "Moderation", "Shop and content", "Programme", "Review settings"]);
    // The no-review marker takes reviewing from an owner but not their menu, as before.
    expect(buildNav(toAdmin(by(["no_review"], true))).primary.map((item) => item.label)).toEqual(["Overview", "Review", "Projects", "Tickets", "Fulfillment"]);
  });

  test("no group or link is empty, and every group has an id", () => {
    const owner = buildNav(toAdmin(by([], true)));
    expect(new Set(owner.groups.map((group) => group.id)).size).toBe(owner.groups.length);
    for (const group of owner.groups) expect(group.items.length, group.label).toBeGreaterThan(0);
  });
});
