import { describe, expect, test } from "bun:test";
import { approvedFinding, hasWording, precheckFindings, toggleWording, WORDING_INTRO } from "./noteWording";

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
  test("what was flagged names the program, and a pre-check gives one row per finding", () => {
    expect(approvedFinding("check:a", "Summer of Making").label).toBe("Already approved in Summer of Making");
    expect(precheckFindings({ id: "b", detail: { findings: [{ id: "setup", label: "Setup steps are missing." }, { id: 3 }] } })).toEqual([
      { id: "check:b:setup", kind: "precheck", label: "Setup steps are missing.", line: "Setup steps are missing." },
    ]);
    expect(precheckFindings(undefined)).toEqual([]);
  });
});
