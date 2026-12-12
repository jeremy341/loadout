import { describe, expect, test } from "bun:test";
import { draftDirty, EMPTY_DRAFT, parseDraft, parseSavedStep, reachableStep, stepOfField, stepProblem, stepValid, WIZARD_STEPS, wizardSteps } from "./wizard";

const full = { track: "Systems", description: "A small packet router for my home network", title: "Mini router", repoUrl: "", demoUrl: "" };

describe("wizard steps", () => {
  test("there are five steps in order: track, idea, name, links, check", () => {
    expect(WIZARD_STEPS.map((step) => step.key)).toEqual(["track", "idea", "name", "links", "check"]);
    expect(WIZARD_STEPS[0].heading).toBe("Which track is it?");
  });

  test("software and hardware both have five steps; only the fourth reads differently", () => {
    for (const track of ["", "Tools", "Systems", "Compute", "Hardware"]) expect(wizardSteps(track)).toHaveLength(5);
    expect(wizardSteps("Systems").map((step) => step.label)).toEqual(["Track", "Idea", "Name", "Links", "Check"]);
    expect(wizardSteps("").map((step) => step.label)).toEqual(["Track", "Idea", "Name", "Links", "Check"]);
    const hardware = wizardSteps("Hardware");
    expect(hardware.map((step) => step.label)).toEqual(["Track", "Idea", "Name", "Build", "Check"]);
    expect(hardware.map((step) => step.key)).toEqual(["track", "idea", "name", "links", "check"]);
    expect(hardware[3].heading).toBe("Build files");
    expect(wizardSteps("Tools")[3].heading).toBe("Link it up");
  });

  test("the track step needs a track, and says so in one sentence", () => {
    expect(stepValid(0, EMPTY_DRAFT)).toBe(false);
    expect(stepProblem(0, EMPTY_DRAFT)).toEqual({ field: "track", message: "Pick a track to continue." });
    expect(stepValid(0, { ...EMPTY_DRAFT, track: "Hardware" })).toBe(true);
    expect(stepValid(0, { ...EMPTY_DRAFT, track: "Tools" })).toBe(true);
    expect(stepValid(0, { ...EMPTY_DRAFT, track: "Decide later" })).toBe(false);
  });

  test("the idea step needs 10 to 500 characters", () => {
    expect(stepValid(1, { ...full, description: "short" })).toBe(false);
    expect(stepValid(1, { ...full, description: "x".repeat(501) })).toBe(false);
    expect(stepValid(1, full)).toBe(true);
  });

  test("the name step needs a title", () => {
    expect(stepProblem(2, { ...full, title: "  " })).toMatchObject({ field: "title" });
    expect(stepValid(2, full)).toBe(true);
  });

  test("the links step passes when empty and stops a bad address", () => {
    expect(stepValid(3, full)).toBe(true);
    expect(stepProblem(3, { ...full, repoUrl: "http://example.com/x" })).toMatchObject({ field: "repoUrl" });
    expect(stepProblem(3, { ...full, demoUrl: "nope" })).toMatchObject({ field: "demoUrl" });
  });

  test("the check step is never stopped by itself", () => {
    expect(stepValid(4, EMPTY_DRAFT)).toBe(true);
  });

  test("reachableStep is the first invalid step, or the check", () => {
    expect(reachableStep(EMPTY_DRAFT)).toBe(0);
    expect(reachableStep({ ...EMPTY_DRAFT, track: "Tools" })).toBe(1);
    expect(reachableStep({ ...EMPTY_DRAFT, track: "Tools", description: full.description })).toBe(2);
    expect(reachableStep(full)).toBe(4);
  });

  test("a server error field maps to its step", () => {
    expect(["track", "description", "title", "repoUrl", "demoUrl", undefined].map(stepOfField)).toEqual([0, 1, 2, 3, 3, 4]);
  });
});

describe("draft storage", () => {
  test("nothing typed is not dirty", () => {
    expect(draftDirty(EMPTY_DRAFT)).toBe(false);
    expect(draftDirty({ ...EMPTY_DRAFT, title: "  " })).toBe(false);
    expect(draftDirty({ ...EMPTY_DRAFT, track: "Tools" })).toBe(true);
  });

  test("a track that came only from the browser's memory is not typing", () => {
    const remembered = { ...EMPTY_DRAFT, track: "Systems" };
    expect(draftDirty(remembered, { ignoreTrack: true })).toBe(false);
    // Anything the builder typed still counts, and so does a track once they pick it themselves.
    expect(draftDirty({ ...remembered, title: "Mine" }, { ignoreTrack: true })).toBe(true);
    expect(draftDirty(remembered)).toBe(true);
  });

  test("parseDraft survives missing, broken and odd text", () => {
    expect(parseDraft(null)).toEqual(EMPTY_DRAFT);
    expect(parseDraft("{nope")).toEqual(EMPTY_DRAFT);
    expect(parseDraft(JSON.stringify({ track: 4, title: "Hi" }))).toEqual({ ...EMPTY_DRAFT, title: "Hi" });
    expect(parseDraft(JSON.stringify(full))).toEqual(full);
  });
});

describe("parseSavedStep", () => {
  test("returns the saved step, never past what the draft allows", () => {
    expect(parseSavedStep(JSON.stringify({ ...full, step: 2 }), full)).toBe(2);
    expect(parseSavedStep(JSON.stringify({ ...full, step: 4 }), { ...full, title: "" })).toBe(2);
    expect(parseSavedStep(JSON.stringify({ ...full, step: -3 }), full)).toBe(0);
  });

  test("falls back to the furthest allowed step when nothing usable is saved", () => {
    expect(parseSavedStep(null, full)).toBe(4);
    expect(parseSavedStep("{nope", full)).toBe(4);
    expect(parseSavedStep(JSON.stringify(full), full)).toBe(4);
  });
});
