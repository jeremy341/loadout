import { describe, expect, test } from "bun:test";
import type { DocsSection } from "../../contracts/docs";
import { findPinned, pinnedAnswerFor } from "./pinned";

const intro: DocsSection = { path: "/docs/eligibility", anchor: "", heading: "", text: "LOADOUT is for high-school students aged 13 to 18. You don't need to belong to a club." };
const status: DocsSection = { path: "/docs/eligibility", anchor: "where-things-stand", heading: "Where do things stand", text: "LOADOUT hasn't opened. Hack Club acceptance, funding and a start date aren't even confirmed." };

describe("pinned questions", () => {
  test("recognizes high-stakes age and launch-status questions", () => {
    expect(findPinned("what ages can join")?.path).toBe("/docs/eligibility");
    expect(findPinned("when is the launch date")?.anchor).toBe("where-things-stand");
    expect(findPinned("is LOADOUT live yet?")?.anchor).toBe("where-things-stand");
  });

  test("whole words only: manage, package, message, storage, hold, gold and folder are not age questions", () => {
    for (const question of ["how do I manage my package", "send a message about storage", "can I hold gold in a folder", "what is the old way", "stage the page"]) {
      expect(findPinned(question)).toBeNull();
    }
  });
});

describe("pinned answers are quoted from the retrieved section", () => {
  test("the age answer is the section's own sentence", () => {
    expect(pinnedAnswerFor("what ages can join", [status, intro])?.text).toBe("LOADOUT is for high-school students aged 13 to 18.");
  });

  test("the status answer follows the Docs text, so it cannot go stale", () => {
    expect(pinnedAnswerFor("when is the launch date", [status])?.text).toBe("LOADOUT hasn't opened.");
    const opened = { ...status, text: "LOADOUT is open. Submissions are live." };
    expect(pinnedAnswerFor("when is the launch date", [opened])?.text).toBe("LOADOUT is open.");
  });

  test("no section, or no matching sentence, means no pinned answer", () => {
    expect(pinnedAnswerFor("what ages can join", [status])).toBeNull();
    expect(pinnedAnswerFor("when is the launch date", [{ ...status, text: "Nothing to see here." }])).toBeNull();
  });
});
