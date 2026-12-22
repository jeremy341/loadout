import { describe, expect, test } from "bun:test";
import { JOKE_URL, parseJoke } from "./joke";
import { parseSlang, parseSlangAnswer, roastPrompt, slangTerm, slangUrl } from "./rules";

describe("jokes", () => {
  test("the service is asked for safe jokes with every flagged category left out", () => {
    expect(JOKE_URL.startsWith("https://")).toBe(true);
    expect(JOKE_URL).toContain("safe-mode");
    for (const flag of ["nsfw", "religious", "political", "racist", "sexist", "explicit"]) expect(JOKE_URL).toContain(flag);
  });

  test("reads a one-line joke and a setup with its punchline", () => {
    expect(parseJoke({ error: false, safe: true, type: "single", joke: "A joke." })).toBe("A joke.");
    expect(parseJoke({ error: false, safe: true, type: "twopart", setup: "Why?", delivery: "Because." })).toBe("Why?\nBecause.");
  });

  test("an error, an unsafe or flagged joke, an empty or long one, or another shape gives nothing", () => {
    expect(parseJoke({ error: true })).toBeNull();
    expect(parseJoke({ error: false, safe: false, type: "single", joke: "x" })).toBeNull();
    expect(parseJoke({ error: false, safe: true, type: "single", joke: "x", flags: { nsfw: true } })).toBeNull();
    expect(parseJoke({ error: false, safe: true, type: "single", joke: "  " })).toBeNull();
    expect(parseJoke({ error: false, safe: true, type: "single", joke: "x".repeat(501) })).toBeNull();
    expect(parseJoke({ error: false, safe: true, type: "twopart", setup: "Why?" })).toBeNull();
    expect(parseJoke(null)).toBeNull();
  });
});

describe("slang", () => {
  test("takes a word or short phrase and refuses anything else", () => {
    expect(slangTerm("  no   cap ")).toBe("no cap");
    expect(slangTerm("it's")).toBe("it's");
    for (const bad of ["", "<@U1>", "a".repeat(41), "x/y", "https://x"]) expect(slangTerm(bad)).toBeNull();
    expect(slangUrl("no cap")).toBe("https://api.urbandictionary.com/v0/define?term=no%20cap");
  });

  test("keeps the five best-voted definitions, without the dictionary's brackets", () => {
    const list = Array.from({ length: 7 }, (_, i) => ({ definition: `[Meaning] ${i}`, thumbs_up: i }));
    expect(parseSlang({ list })).toEqual(["Meaning 6", "Meaning 5", "Meaning 4", "Meaning 3", "Meaning 2"]);
    expect(parseSlang({ list: [{ nope: 1 }] })).toEqual([]);
    expect(parseSlang(null)).toEqual([]);
  });

  test("NONE or an empty answer means no clean meaning", () => {
    expect(parseSlangAnswer("NONE")).toBeNull();
    expect(parseSlangAnswer("none.")).toBeNull();
    expect(parseSlangAnswer(" ")).toBeNull();
    expect(parseSlangAnswer("It means honestly.")).toBe("It means honestly.");
  });
});

describe("roasts", () => {
  test("the prompt carries no name or id, only whether it is the asker", () => {
    expect(roastPrompt(true)).toBe("Write a roast of the person who asked for it.");
    expect(roastPrompt(false)).not.toMatch(/U\d|<@/);
  });
});
