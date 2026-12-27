import { afterAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realNavigation from "next/navigation";
import { resolveAccess } from "@/lib/reviewer/access";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";
import { buildNav } from "./nav";

// The hub's tab strip sits under the page head on every hub page (owner decision, 21 Dec 2026). PageHeader draws it, so a page needs
// nothing of its own; the nav comes from the layout through HubNavProvider.
let pathname = "/";
const real = { ...realNavigation };
mock.module("next/navigation", () => ({ ...real, usePathname: () => pathname }));
afterAll(() => {
  mock.module("next/navigation", () => real);
  mock.restore();
});

const { HubNavProvider } = await import("./HubTabs");
const { PageHeader } = await import("./ui");

const owner = resolveAccess({ id: "owner@loadout.test", email: "owner@loadout.test" }, { ownerEmails: ["owner@loadout.test"], roles: [], secondPassEmails: [] });
if (!owner) throw new Error("no access");
const nav = buildNav({ ...owner, session: { slackId: "x", personId: "p1", name: "X" } } as AdminAccess);

const render = (path: string, withNav = true) => {
  pathname = path;
  const head = <PageHeader title="Page" />;
  return renderToStaticMarkup(withNav ? <HubNavProvider nav={nav}>{head}</HubNavProvider> : head);
};

describe("the hub tab strip", () => {
  test("follows the page head on a hub page, with the page's tab marked", () => {
    const html = render("/ideas");
    expect(html.indexOf("</header>")).toBeLessThan(html.indexOf('aria-label="Moderation"'));
    expect(html).toContain('aria-current="page" href="/ideas"');
    for (const label of ["Reports", "Violations", "Bans", "Ideas"]) expect(html).toContain(`>${label}</a>`);
  });

  test("draws nothing outside a hub, on Review settings (its own strip), or without the layout's nav", () => {
    expect(render("/projects")).not.toContain("rv-hub-tabs");
    expect(render("/review/fields")).not.toContain("rv-hub-tabs");
    expect(render("/bans", false)).not.toContain("rv-hub-tabs");
  });
});
