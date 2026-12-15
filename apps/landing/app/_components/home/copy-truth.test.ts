import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { faqItems } from "./faq-items";

// Owner decisions that homepage copy must keep (cleanup of 14 Dec 2026): research bonus is planned, a ban freezes Ore, savings
// reach 30% without a General Requisition, and no start date is "not confirmed", not "does not exist".
const read = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");

describe("homepage copy matches the owner decisions", () => {
  test("Research Mode promises no bonus Track XP", () => {
    const tracks = read("Tracks.tsx");
    expect(tracks).not.toMatch(/bonus Track XP/i);
    expect(tracks).toMatch(/coming/i);
  });
  test("a ban freezes Ore and nothing is taken back", () => {
    const answer = faqItems.find((item) => item.question === "What if someone cheats?")?.answer ?? "";
    expect(answer).toMatch(/freezes your Ore/);
    expect(answer).not.toMatch(/lose everything|taken back/i);
  });
  test("the savings row does not promise 40% without a General Requisition", () => {
    const levels = read("LevelsAndRewards.tsx");
    expect(levels).not.toMatch(/Up to 40% off in total/);
    expect(levels).toMatch(/30% off with a Field Requisition/);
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
