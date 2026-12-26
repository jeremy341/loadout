import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PlatformNotFound } from "./PlatformNotFound";
import { displayPath } from "./map";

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

  test("has one heading and the two ways back", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("Page not found");
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/docs"');
  });
});
