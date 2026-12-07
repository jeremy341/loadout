import { expect, it } from "bun:test";
import { normalizeConfusables } from "./confusables";

it("normalizes Unicode lookalikes, combining marks, zero-width and soft hyphen", () => {
  expect(normalizeConfusables("ｆúсk\u200B")).toBe("fuck");
});
