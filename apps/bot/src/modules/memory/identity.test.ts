import { describe, expect, test } from "bun:test";
import { labelPeople } from "../recap/neutral";
import { identityProblem, shownFacts } from "./identity";

const SITE = "https://site.test";
const people = labelPeople([{ id: "U0000000ADA1", name: "Ada Lovelace" }]);

describe("the identity check", () => {
  test("keeps an ordinary fact about interests or work", () => {
    expect(identityProblem("is building a line-following robot", people, SITE)).toBeNull();
    expect(identityProblem("likes short step-by-step help", people, SITE)).toBeNull();
  });

  test("drops any fact with a digit, which catches ages, years and account numbers", () => {
    expect(identityProblem("is 14 years old", people, SITE)).toBe("digit");
    expect(identityProblem("uses Python 3", people, SITE)).toBe("digit");
  });

  test("drops a fact that names a person it knows, and one that names a speaker label (which has a digit)", () => {
    expect(identityProblem("is friends with Ada", people, SITE)).toBe("name");
    expect(identityProblem("asked Person 2 for help", people, SITE)).toBe("digit");
  });

  test("drops contact details, handles, addresses and links through the community-fact rules", () => {
    expect(identityProblem("can be reached at someone@example.com", people, SITE)).toBe("screen");
    expect(identityProblem("pings @helper a lot", people, SITE)).toBe("screen");
    expect(identityProblem("meets on Hauptstrasse", people, SITE)).toBe(null);
    expect(identityProblem("lives on Hauptstrasse 5", people, SITE)).toBe("digit");
    expect(identityProblem("shares code at https://example.com/code", people, SITE)).toBe("screen");
  });

  test("shownFacts keeps the facts that pass and counts the ones that do not", () => {
    const facts = [{ text: "likes Rust" }, { text: "is 14" }, { text: "is building a clock" }];
    expect(shownFacts(facts, people, SITE)).toEqual({ shown: [{ text: "likes Rust" }, { text: "is building a clock" }], hidden: 1 });
  });
});
