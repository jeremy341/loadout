import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { faqItems } from "./faq-items";

// Owner decisions that public copy must keep (cleanup of 14 Dec 2026): research bonus is planned, a ban freezes Ore, savings
// reach 30% without a General Requisition, and no start date is "not confirmed", not "does not exist". Research Mode and the
// savings rules left the homepage in the Dec 2026 redesign (.ulpi/design/homepage-redesign.md), so those checks read the
// homepage files that still mention them and the Docs pages that now hold them.
const read = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");
const doc = (slug: string) => readFileSync(join(import.meta.dir, "../../../../../content/docs", `${slug}.md`), "utf8");

describe("homepage copy matches the owner decisions", () => {
  test("Research Mode promises no bonus Track XP", () => {
    for (const copy of [read("Loop.tsx"), read("Tracks.tsx"), doc("research")]) expect(copy).not.toMatch(/bonus Track XP/i);
    expect(read("Loop.tsx")).toMatch(/Coming later/);
    expect(doc("research")).toMatch(/Research bonus is planned/);
  });
  test("a ban freezes Ore and nothing is taken back", () => {
    const answer = faqItems.find((item) => item.question === "What if someone cheats?")?.answer ?? "";
    expect(answer).toMatch(/freezes your Ore/);
    expect(answer).not.toMatch(/lose everything|taken back/i);
  });
  test("the savings rules do not promise 40% without a General Requisition", () => {
    const rules = doc("requisitions");
    expect(rules).not.toMatch(/Up to 40% off in total/);
    expect(rules).toMatch(/at most \*\*30%\*\*/);
    expect(read("Loop.tsx")).not.toMatch(/40%/);
  });
  test("the launch answer does not deny a start date outright", () => {
    const answer = faqItems.find((item) => item.question === "Is it open yet?")?.answer ?? "";
    expect(answer).not.toMatch(/there's no start date/i);
    expect(answer).toMatch(/No start date has been confirmed/);
  });
  test("Hackatime and Lapse wording matches the Docs", () => {
    const answer = faqItems.find((item) => item.question === "How is my time tracked?")?.answer ?? "";
    expect(answer).not.toMatch(/other non-code work/);
    expect(answer).toMatch(/Lapse for Hardware projects/);
  });
});
