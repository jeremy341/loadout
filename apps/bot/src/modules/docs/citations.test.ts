import { expect, test } from "bun:test";
import { citationLinks } from "./citations";

// Fixture copied from apps/landing/lib/platform/bot/qa.ts checkLinks: ten links max,
// each string at most 300 chars, beginning with one slash (not two).
function siteAcceptsLinks(raw: unknown): boolean {
  if (!Array.isArray(raw) || raw.length > 10) return false;
  return raw.every((link) => typeof link === "string" && link.length <= 300 && link.startsWith("/") && !link.startsWith("//"));
}

test("citations are site paths accepted by the published QA route rule", () => {
  const links = citationLinks([{ path: "/docs/progress", anchor: "levels", heading: "Levels", text: "LV.15" }]);
  expect(links).toEqual(["/docs/progress#levels"]);
  expect(siteAcceptsLinks(links)).toBe(true);
});
