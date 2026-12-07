import { expect, test } from "bun:test";
import { expandTerms } from "./synonyms";

test("expands user language into published Docs terminology", () => {
  expect(expandTerms("bolts for a project")).toContain("ore");
});
