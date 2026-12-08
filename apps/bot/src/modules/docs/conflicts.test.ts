import { expect, test } from "bun:test";
import { conflictFor, conflictPaths, namesConflict } from "./conflicts";

test("flags Era duration disagreement and names both pages", () => {
  const conflict = conflictFor("how long does an era last");
  expect(conflict?.pages).toContain("/docs/eras");
  expect(conflict?.pages).toContain("/docs/faq");
  const note = namesConflict("how long does an era last") ?? "";
  expect(note).toContain("The published pages differ");
  expect(note).toContain("Eras, FAQ, Progress");
  expect(conflictPaths("how long does an era last")).toEqual(["/docs/eras", "/docs/faq", "/docs/progress"]);
});

test("the note carries no bare paths, because the pages travel as citation links", () => {
  expect(namesConflict("what is an era")).not.toMatch(/\/docs\//);
});

test("matches whole words only, so general, operation and camera never trigger it", () => {
  for (const question of ["what is the general policy", "how does the operation work", "can I use a camera", "several generated pages", "how long does shipping take"]) {
    expect(conflictFor(question)).toBeNull();
    expect(namesConflict(question)).toBeNull();
    expect(conflictPaths(question)).toEqual([]);
  }
  expect(conflictFor("When does the next Era start?")).not.toBeNull();
  expect(conflictFor("what are eras?")).not.toBeNull();
});
