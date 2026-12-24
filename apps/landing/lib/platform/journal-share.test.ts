import { describe, expect, test } from "bun:test";
import { isShareAddress, isSharedJournalPath, newShareToken, sharedJournalPath, tokenMatches } from "./journal-share";

describe("journal share token", () => {
  const token = newShareToken();

  test("is long, URL safe and different every time", () => {
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newShareToken()).not.toBe(token);
  });

  test("matches only itself", () => {
    expect(tokenMatches(token, token)).toBe(true);
    for (const given of ["", token.slice(1), `${token}a`, newShareToken()]) expect(tokenMatches(token, given)).toBe(false);
  });

  test("no stored token matches nothing, not even an empty one", () => {
    for (const stored of [null, undefined, ""]) {
      expect(tokenMatches(stored, "")).toBe(false);
      expect(tokenMatches(stored, token)).toBe(false);
    }
  });

  test("only the exact page shape is open without the gate", () => {
    const path = sharedJournalPath("cm123abc", token);
    expect(isShareAddress("cm123abc", token)).toBe(true);
    expect(isSharedJournalPath(path)).toBe(true);
    for (const other of ["/journals", "/journals/cm123abc", `${path}/`, `${path}/extra`, `/dashboard${path}`, `/journals/a.b/${token}`, `/journals/cm123abc/${token.slice(1)}`]) {
      expect(isSharedJournalPath(other)).toBe(false);
    }
  });
});
