import { expect, test } from "bun:test";
import { checkDisplayName } from "./profile";

test("a name is tidied, and links, mentions, rude words and staff titles are refused", () => {
  expect(checkDisplayName("  José   O'Neil ")).toEqual({ ok: true, name: "José O'Neil" });
  for (const bad of ["a", "x".repeat(25), "http://x.test", "<@U123>", "admin", "f.u.c.k", "", 7]) expect(checkDisplayName(bad).ok).toBe(false);
});
