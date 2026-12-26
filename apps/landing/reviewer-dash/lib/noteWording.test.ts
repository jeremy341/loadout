import { describe, expect, test } from "bun:test";
import { hasWording, toggleWording, WORDING_INTRO, wordingFor } from "./noteWording";

describe("ready wording for the builder", () => {
  test("ticking writes the line under one opening, and unticking takes it back out", () => {
    const one = toggleWording("", "Fix the demo.");
    expect(one).toBe(`${WORDING_INTRO}\n- Fix the demo.`);
    const two = toggleWording(one, "Add a README.");
    expect(two).toBe(`${WORDING_INTRO}\n- Fix the demo.\n- Add a README.`);
    expect(toggleWording(toggleWording(two, "Fix the demo."), "Add a README.")).toBe("");
  });
  test("what the reviewer wrote stays", () => {
    const note = toggleWording("Nice start.", "Fix the demo.");
    expect(hasWording(note, "Fix the demo.")).toBe(true);
    expect(toggleWording(note, "Fix the demo.")).toBe("Nice start.");
  });
  test("something already approved is offered first, and named", () => {
    expect(wordingFor({ approvedIn: '"Old tool"' })[0]).toMatchObject({ found: true, line: 'Part of this was already approved in "Old tool". Please say what is new since then.' });
    expect(wordingFor({}).some((item) => item.id === "approved")).toBe(false);
  });
});
