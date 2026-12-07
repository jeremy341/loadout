import { expect, it } from "bun:test";
import { isAllowedUrl } from "./urls";

it.each([
  ["https://loadout.dino.icu.evil.io/docs/start", false],
  ["https://evilloadout.dino.icu/docs/start", false],
  ["https://loadout.dino.icu@evil.com/docs/start", false],
  ["https://loadout.dino.icu/docs/nonexistent", false],
  ["http://loadout.dino.icu/docs/start", false],
  ["https://github.com/evil/repo", false],
  ["https://loadout.dino.icu/docs/progress", true],
  ["https://anything.loadout.dino.icu/docs/start", true],
] as const)("checks URL %s", (url, allowed) => {
  expect(isAllowedUrl(url, { siteBaseUrl: "https://loadout.dino.icu", knownDocPaths: new Set(["/docs/progress", "/docs/start"]), retrievedText: "" })).toBe(allowed);
});

it("does not allow userinfo, mismatched labels, ungrounded citations, or bare domains", () => {
  for (const text of ["https://loadout.dino.icu@evil.io/docs/start", "<https://loadout.dino.icu/docs/start|evil.io>", "https://loadout.dino.icu/docs/secret", "loadout-dino.icu/login"]) {
    expect(isAllowedUrl(text, { siteBaseUrl: "https://loadout.dino.icu", knownDocPaths: new Set(["/docs/start"]), retrievedText: "" })).toBe(false);
  }
});
