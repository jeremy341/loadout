import { describe, expect, it } from "bun:test";
import { checkJournalBody, checkJournalHours, checkJournalText, checkJournalTitle, formatHours, journalOpen, journalTextNeeded, lapseAdvice, wordCount } from "./journal";

describe("checkJournalTitle", () => {
  it("trims and collapses spaces", () => {
    const r = checkJournalTitle("  First   parser ");
    expect(r.ok && r.value).toBe("First parser");
  });
  it("is optional, as in Pixl: empty and missing are an empty title", () => {
    for (const v of ["", "   ", null, undefined]) {
      const r = checkJournalTitle(v);
      expect(r.ok && r.value).toBe("");
    }
  });
  it("rejects non-strings", () => {
    expect(checkJournalTitle(4).ok).toBe(false);
  });
  it("allows 120 characters and no more", () => {
    expect(checkJournalTitle("a".repeat(120)).ok).toBe(true);
    expect(checkJournalTitle("a".repeat(121)).ok).toBe(false);
  });
});

describe("checkJournalBody", () => {
  it("accepts markdown and normalises line endings", () => {
    const r = checkJournalBody("# Done\r\n- parsed\r\n");
    expect(r.ok && r.value).toBe("# Done\n- parsed");
  });
  it("rejects empty and non-strings", () => {
    expect(checkJournalBody("").ok).toBe(false);
    expect(checkJournalBody(undefined).ok).toBe(false);
  });
  it("allows 5000 characters and no more", () => {
    expect(checkJournalBody("a".repeat(5000)).ok).toBe(true);
    expect(checkJournalBody("a".repeat(5001)).ok).toBe(false);
  });
  it("leaves a placed photo out of the writing limit, up to a hard cap", () => {
    const photo = "\n![A board](https://cdn.hackclub.com/0199-abcd-1234/a.jpg)";
    expect(checkJournalBody("a".repeat(5000) + photo).ok).toBe(true);
    expect(checkJournalBody("a".repeat(100) + photo.repeat(200)).ok).toBe(false);
  });
});

describe("checkJournalHours", () => {
  it("is optional, as in Pixl: empty and missing are 0 hours", () => {
    for (const v of ["", "  ", null, undefined, 0, "0"]) {
      const r = checkJournalHours(v);
      expect(r.ok && r.value).toBe(0);
    }
  });
  it("accepts 0 to 100 hours, as numbers or strings, kept to two decimals", () => {
    for (const v of [0.25, 1.1, 2.51, 12.25, 40, 100, "2.5", " 3 "]) expect(checkJournalHours(v).ok).toBe(true);
    const r = checkJournalHours("1.234");
    expect(r.ok && r.value).toBe(1.23);
  });
  it("rejects non-numeric input, negative hours and more than 100", () => {
    expect(checkJournalHours("abc").ok).toBe(false);
    expect(checkJournalHours(Number.NaN).ok).toBe(false);
    expect(checkJournalHours(-1).ok).toBe(false);
    expect(checkJournalHours(100.01).ok).toBe(false);
  });
  it("rejects booleans and arrays instead of coercing them to hours", () => {
    expect(checkJournalHours(true).ok).toBe(false);
    expect(checkJournalHours(false).ok).toBe(false);
    expect(checkJournalHours([2.5]).ok).toBe(false);
    expect(checkJournalHours(["12"]).ok).toBe(false);
  });
});

describe("checkJournalText", () => {
  it("needs only a body when the entry logs no time", () => {
    expect(journalTextNeeded(0)).toBe(0);
    expect(checkJournalText("Sketched the case.", 0).ok).toBe(true);
  });
  it("needs 100 characters per logged hour, and at least 100, as Pixl does", () => {
    expect(journalTextNeeded(0.25)).toBe(100);
    expect(journalTextNeeded(4)).toBe(400);
    expect(checkJournalText("x".repeat(99), 0.5).ok).toBe(false);
    expect(checkJournalText("x".repeat(100), 0.5).ok).toBe(true);
    expect(checkJournalText("x".repeat(399), 4).ok).toBe(false);
  });
  it("does not count image embeds as text", () => {
    const body = "x".repeat(60) + "![shot](https://img.example.dev/" + "a".repeat(200) + ".png)";
    expect(checkJournalText(body, 1).ok).toBe(false);
  });
});

describe("wordCount", () => {
  it("counts words", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("   ")).toBe(0);
    expect(wordCount("one")).toBe(1);
    expect(wordCount(" a  b\nc\td ")).toBe(4);
  });
});

describe("lapseAdvice", () => {
  it("is silent up to 7 hours and for non-Hardware tracks", () => {
    expect(lapseAdvice(0.25, "Hardware")).toBeNull();
    expect(lapseAdvice(7, "Hardware")).toBeNull();
    expect(lapseAdvice(Number.NaN, "Hardware")).toBeNull();
    expect(lapseAdvice(8, "Tools")).toBeNull();
  });
  it("reminds Hardware builders about the project-level Lapse requirement", () => {
    const advice = lapseAdvice(7.25, "Hardware");
    expect(advice).toContain("at least one Lapse recording");
    expect(advice).toContain("any one journal entry");
    expect(advice).not.toMatch(/[–—]|\s-\s/);
    expect(lapseAdvice(12, "Hardware")).toBe(advice);
  });
});

describe("journalOpen", () => {
  it("is open for draft, logging and needs-changes only", () => {
    for (const s of ["draft", "logging", "needs-changes"]) expect(journalOpen(s)).toBe(true);
    for (const s of ["in-review", "approved", "rejected", "submitted", ""]) expect(journalOpen(s)).toBe(false);
  });
});

describe("formatHours", () => {
  it("formats singular, plural and fractions", () => {
    expect(formatHours(1)).toBe("1 hour");
    expect(formatHours(2.25)).toBe("2.25 hours");
    expect(formatHours(0.5)).toBe("0.5 hours");
  });
  it("pluralises the rounded number it actually displays", () => {
    expect(formatHours(0.999)).toBe("1 hour");
    expect(formatHours(1.004)).toBe("1 hour");
  });
});
