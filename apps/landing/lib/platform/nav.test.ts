import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { COMMUNITY_TABS } from "./community";
import { ACCOUNT_MENU, currentLink, currentTab, EXPLORE_TABS, isBarePath, isLinkCurrent, LEDGER_HREF, legacyTarget, NOTIFICATIONS_HREF, PHONE_LINKS, SIDEBAR_GROUPS, SIDEBAR_LINKS } from "./nav";

describe("participant sidebar", () => {
  test("has eight links in three groups, Projects first", () => {
    expect(SIDEBAR_GROUPS.map((group) => [group.label, ...group.links.map((link) => link.label)])).toEqual([
      ["Build", "Projects", "Expeditions", "Docs"],
      ["Crew", "Explore", "Community"],
      ["Kit", "Shop", "Orders", "Custom Orders"],
    ]);
    expect(SIDEBAR_LINKS.map((link) => link.href)).toEqual([
      "/dashboard/projects",
      "/dashboard/shop/expeditions",
      "/docs/start",
      "/dashboard/explore",
      "/dashboard/community",
      "/dashboard/shop",
      "/dashboard/orders",
      "/dashboard/custom-orders",
    ]);
  });

  test("every link has a sprite of its own that exists", () => {
    expect(new Set(SIDEBAR_LINKS.map((link) => link.sprite)).size).toBe(SIDEBAR_LINKS.length);
    for (const link of SIDEBAR_LINKS) expect(existsSync(join(import.meta.dir, `../../public/loadout/sprites/${link.sprite}.png`)), link.sprite).toBe(true);
  });

  test("the phone bar holds four of the links, and More has the rest", () => {
    expect(PHONE_LINKS.map((link) => link.label)).toEqual(["Projects", "Explore", "Shop", "Community"]);
    for (const link of PHONE_LINKS) expect(SIDEBAR_LINKS).toContain(link);
  });

  test("has no Overview, no Referrals and no staff link", () => {
    const labels = SIDEBAR_LINKS.map((link) => link.label);
    for (const gone of ["Overview", "Referrals", "Ship"]) expect(labels).not.toContain(gone);
    for (const link of SIDEBAR_LINKS) expect(link.href).not.toMatch(/reviewer|staff|users|audit|flags|events|referrals/);
  });

  test("Ideas, Profile, Ledger and Settings are not sidebar links", () => {
    const labels = SIDEBAR_LINKS.map((link) => link.label);
    for (const gone of ["Ideas", "Profile", "Ledger", "Settings"]) expect(labels).not.toContain(gone);
  });

  test("Community is one link and owns the pages under it", () => {
    const community = SIDEBAR_LINKS.find((link) => link.label === "Community");
    expect(community).toMatchObject({ href: "/dashboard/community" });
    expect(SIDEBAR_LINKS.filter((link) => link.href.startsWith("/dashboard/community"))).toHaveLength(1);
  });

  test("every link is a dashboard route, except public destinations, and none repeats", () => {
    for (const link of SIDEBAR_LINKS) expect(link.href.startsWith(link.label === "Docs" ? "/docs/" : "/dashboard")).toBe(true);
    expect(new Set(SIDEBAR_LINKS.map((link) => link.href)).size).toBe(SIDEBAR_LINKS.length);
  });

  test("the account menu holds Profile, Ledger, Notifications, Orders, Referrals and Settings", () => {
    expect(ACCOUNT_MENU.map((item) => item.label)).toEqual(["Profile", "Ledger", "Notifications", "Orders", "Referrals", "Settings"]);
    for (const item of ACCOUNT_MENU) expect(item.href.startsWith("/dashboard/")).toBe(true);
  });

  test("the Ore link leads to the Ledger and the bell to Notifications", () => {
    expect(LEDGER_HREF).toBe("/dashboard/ledger");
    expect(NOTIFICATIONS_HREF).toBe("/dashboard/notifications");
  });
});

describe("section tabs", () => {
  test("Explore has Builders and Ideas", () => {
    expect(EXPLORE_TABS.map((tab) => tab.label)).toEqual(["Builders", "Ideas"]);
    expect(EXPLORE_TABS.map((tab) => tab.href)).toEqual(["/dashboard/explore", "/dashboard/ideas"]);
  });

  const explore: [string, string | null][] = [
    ["/dashboard/explore", "Builders"],
    ["/dashboard/explore/abc", "Builders"],
    ["/dashboard/builders/jolt", "Builders"],
    ["/dashboard/ideas", "Ideas"],
    ["/dashboard/ideas/abc", "Ideas"],
    ["/dashboard/community/ideas", null],
  ];
  for (const [path, label] of explore) {
    test(`${path} is ${label ?? "no"} tab in Explore`, () => {
      expect(currentTab(EXPLORE_TABS, path)?.label ?? null).toBe(label);
    });
  }
});

describe("current link", () => {
  const cases: [string, string | null][] = [
    ["/dashboard", null],
    ["/dashboard/", null],
    ["/dashboardx", null],
    ["/dashboard/projects/new", "Projects"],
    ["/dashboard/projects", "Projects"],
    ["/dashboard/projects/abc", "Projects"],
    ["/dashboard/tracks/tools", "Projects"],
    ["/dashboard/explore", "Explore"],
    ["/dashboard/explore/abc", "Explore"],
    ["/dashboard/ideas", "Explore"],
    ["/dashboard/ideas/abc", "Explore"],
    ["/dashboard/notifications", null],
    ["/dashboard/builders/jolt", "Explore"],
    ["/dashboard/shop", "Shop"],
    ["/dashboard/shop/raspberry-pi-5", "Shop"],
    ["/dashboard/shop/expeditions", "Expeditions"],
    ["/dashboard/shop/expeditions/profile-it", "Expeditions"],
    ["/dashboard/orders", "Orders"],
    ["/dashboard/orders/abc", "Orders"],
    ["/dashboard/custom-orders", "Custom Orders"],
    ["/dashboard/custom-orders/abc", "Custom Orders"],
    ["/dashboard/ledger", null],
    ["/docs/start", "Docs"],
    ["/docs/progress", "Docs"],
    ["/dashboard/profile", null],
    ["/dashboard/settings", null],
    ["/dashboard/referrals", null],
    ["/dashboard/community", "Community"],
    ["/dashboard/community/ideas", "Community"],
    ["/dashboard/community/events", "Community"],
    ["/dashboard/communityx", null],
  ];
  for (const [path, label] of cases) {
    test(`${path} is ${label ?? "no link"}`, () => {
      expect(currentLink(path)?.label ?? null).toBe(label);
    });
  }

  test("a path is not matched by a longer name that shares its start", () => {
    expect(isLinkCurrent("/dashboard/projectsx", "/dashboard/projects")).toBe(false);
    expect(isLinkCurrent("/dashboard/shopping", "/dashboard/shop")).toBe(false);
  });

  test("exactly one link is current on a page that has one", () => {
    for (const path of ["/dashboard/projects", "/dashboard/projects/abc", "/dashboard/shop/expeditions/x", "/dashboard/shop/y", "/dashboard/orders", "/dashboard/ideas"]) {
      expect(SIDEBAR_LINKS.filter((link) => isLinkCurrent(path, link.href))).toHaveLength(1);
    }
  });
});

// Every participant destination with a fixed address stays within two interactions of any page that
// has the shell. One interaction is a click on a sidebar link, the Ore link or the bell. Two is a sidebar link then a tab in its
// section, the account menu then a link, Community's tab row, or the All news link on This Era. Addresses with an id are reached from a
// list page and are covered by the browser test (e2e/platform-nav.spec.ts).
describe("every fixed destination is reachable within two interactions", () => {
  const clicks = new Map<string, number>();
  const note = (href: string, count: number) => clicks.set(href, Math.min(clicks.get(href) ?? Infinity, count));
  for (const link of SIDEBAR_LINKS) note(link.href, 1);
  note(LEDGER_HREF, 1);
  note(NOTIFICATIONS_HREF, 1);
  for (const item of ACCOUNT_MENU) note(item.href, 2);
  for (const tab of [...EXPLORE_TABS]) note(tab.href, 2);
  for (const tab of COMMUNITY_TABS) note(tab.href, 2);
  note("/dashboard/community/news", 2); // the All news link on This Era
  note("/dashboard/projects/new", 2); // the New project button on Projects

  const destinations = [
    "/dashboard/projects",
    "/dashboard/projects/new",
    "/dashboard/explore",
    "/dashboard/ideas",
    "/dashboard/community",
    "/dashboard/community/events",
    "/dashboard/community/leaderboard",
    "/dashboard/community/news",
    "/dashboard/shop",
    "/dashboard/shop/expeditions",
    "/dashboard/orders",
    "/dashboard/profile",
    "/dashboard/ledger",
    "/dashboard/notifications",
    "/dashboard/referrals",
    "/dashboard/settings",
    "/docs/start",
  ];
  for (const href of destinations) {
    test(`${href} takes ${clicks.get(href) ?? "no"} interaction(s)`, () => {
      expect(clicks.get(href) ?? Infinity).toBeLessThanOrEqual(2);
    });
  }

  test("the legacy Expeditions address still redirects into the Shop", () => {
    expect(legacyTarget("/dashboard/expeditions")).toBe("/dashboard/shop/expeditions");
  });
});

describe("old addresses", () => {
  test("/dashboard is not an old address", () => {
    expect(legacyTarget("/dashboard")).toBeNull();
    expect(legacyTarget("/dashboard/")).toBeNull();
  });

  test("Expeditions goes under Shop and a mission keeps its id", () => {
    expect(legacyTarget("/dashboard/expeditions")).toBe("/dashboard/shop/expeditions");
    expect(legacyTarget("/dashboard/expeditions/bare-metal")).toBe("/dashboard/shop/expeditions/bare-metal");
  });

  test("current addresses are not redirected", () => {
    for (const path of ["/dashboard/projects", "/dashboard/projects/new", "/dashboard/shop/expeditions", "/dashboard/shop", "/dashboard/community"]) {
      expect(legacyTarget(path)).toBeNull();
    }
  });
});

describe("bare pages", () => {
  test("the focus tasks open with no sidebar", () => {
    for (const path of ["/dashboard/projects/new", "/dashboard/projects/new/", "/dashboard/projects/abc/ship", "/dashboard/projects/abc/journal/new", "/dashboard/projects/abc/journal/e1/edit"]) {
      expect(isBarePath(path)).toBe(true);
    }
  });

  test("every other page keeps the sidebar", () => {
    for (const path of [
      "/dashboard/projects",
      "/dashboard/projects/abc",
      "/dashboard/projects/new/x",
      "/dashboard/projects/abc/ship/x",
      "/dashboard/projects/abc/journal",
      "/dashboard/projects/abc/journal/e1",
      "/dashboard/explore",
      "/dashboard/sign-in",
    ]) {
      expect(isBarePath(path)).toBe(false);
    }
  });
});
