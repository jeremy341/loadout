import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ACCOUNT_MENU, SIDEBAR_LINKS } from "@/lib/platform/nav";
import { PlatformNotFound } from "./PlatformNotFound";
import { PLACES, ROADS, ROWS, displayPath, routeTo } from "./map";

describe("the places on the 404 map", () => {
  test("are the six real sections, in reading order, at the navigation's addresses", () => {
    expect(PLACES.map((place) => place.label)).toEqual(["Projects", "Explore", "Shop", "Community", "Ledger", "Profile"]);
    const known = new Map([...SIDEBAR_LINKS, ...ACCOUNT_MENU].map((item) => [item.label, item.href]));
    for (const place of PLACES) expect(place.href).toBe(known.get(place.label)!);
  });
});

describe("the trails", () => {
  const start = (d: string) => d.slice(1, d.indexOf(" Q"));
  const end = (d: string) => d.split(" ").slice(-2).join(" ");

  test("each runs unbroken from the cross to the middle of its own place", () => {
    PLACES.forEach((_, index) => {
      const route = routeTo(index);
      expect(start(route[0])).toBe("100 0");
      route.slice(1).forEach((piece, step) => expect(start(piece)).toBe(end(route[step])));
      expect(end(route[route.length - 1])).toBe(`${index % 2 === 0 ? 50 : 150} ${Math.floor(index / 2) * 100 + 50}`);
    });
  });

  test("share the trunk, so every piece is drawn once at rest", () => {
    expect(ROADS).toHaveLength(ROWS + PLACES.length);
    for (let index = 0; index < PLACES.length; index++) for (const piece of routeTo(index)) expect(ROADS).toContain(piece);
  });
});

describe("the address that was asked for", () => {
  const char = (code: number) => String.fromCharCode(code);

  test("is decoded for reading", () => {
    expect(displayPath("/dashboard/my%20project")).toBe("/dashboard/my project");
  });

  test("keeps a broken escape as typed", () => {
    expect(displayPath("/dashboard/100%")).toBe("/dashboard/100%");
  });

  test("drops control, zero width, direction and line separator characters", () => {
    const hidden = [0x0a, 0x7f, 0x061c, 0x200b, 0x202e, 0x2028, 0x2066, 0xfeff].map(char).join("");
    expect(displayPath(`/dashboard/a${hidden}b`)).toBe("/dashboard/ab");
    expect(displayPath("/dashboard/a%E2%80%AEb")).toBe("/dashboard/ab");
  });

  test("is cut at 80 characters without splitting one", () => {
    const shown = displayPath(`/dashboard/${"%F0%9F%A6%86".repeat(200)}`);
    expect(Array.from(shown)).toHaveLength(80);
    expect(shown.endsWith(char(0x2026))).toBe(true);
    expect(shown.isWellFormed()).toBe(true);
  });
});

describe("the page", () => {
  const html = renderToStaticMarkup(<PlatformNotFound variant="shell" />);

  test("has one heading, a named list of places and six links", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("This page is not on the map");
    expect(html).toContain('aria-label="Places to go"');
    expect(html.match(/<a [^>]*href="\/dashboard\//g)).toHaveLength(PLACES.length);
  });

  test("names each link by its section and describes it with the note", () => {
    expect(html).toContain('aria-labelledby="pf-nf-projects"');
    expect(html).toContain('aria-describedby="pf-nf-projects-note"');
    expect(html).toContain('id="pf-nf-projects-note"');
  });

  test("hides every drawing from assistive technology and uses no filled button", () => {
    expect(html.match(/<svg/g)).toHaveLength(html.match(/<svg[^>]*aria-hidden="true"/g)!.length);
    expect(html).not.toContain('data-variant="primary"');
  });

  test("says this address until the browser knows the path", () => {
    expect(html).toContain("Nothing is at this address.");
  });
});
