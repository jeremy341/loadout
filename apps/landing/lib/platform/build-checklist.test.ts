import { describe, expect, test } from "bun:test";
import { checklistFor, CODING_HOURS_COPY, hardwareChecklist, HARDWARE_BUILD_FILES, softwareChecklist, STATE_WORDS } from "./build-checklist";
import { EMPTY_DRAFT } from "./wizard";

const draft = { ...EMPTY_DRAFT, track: "Systems", description: "A small packet router for my home network", title: "Mini router" };
const states = (items: { id: string; state: string }[]) => Object.fromEntries(items.map((item) => [item.id, item.state]));

describe("hardware build-file checklist", () => {
  test("lists the four build files in order, with the spec wording", () => {
    expect(hardwareChecklist().map((item) => item.label)).toEqual([
      "Bill of materials",
      "STEP file of the parts",
      "CAD source, or an Onshape link",
      "README with an image",
    ]);
    expect(HARDWARE_BUILD_FILES).toHaveLength(4);
  });

  test("none is met while a project is being created, and each says Not yet", () => {
    for (const item of hardwareChecklist()) {
      expect(item.state).toBe("not-yet");
      expect(STATE_WORDS[item.state]).toBe("Not yet");
    }
  });

  test("it never mentions Lapse", () => {
    const text = JSON.stringify(hardwareChecklist()) + JSON.stringify(Object.values(STATE_WORDS));
    expect(text.toLowerCase()).not.toContain("lapse");
  });

  test("the check step shows it for Hardware and the software lines for the other tracks", () => {
    expect(checklistFor({ ...draft, track: "Hardware" }).map((item) => item.id)).toEqual(["bom", "step-file", "cad-source", "readme-image"]);
    expect(checklistFor(draft).map((item) => item.id)).toEqual(["track", "description", "source", "readme", "demo"]);
  });
});

describe("software build check", () => {
  test("uses the ship gate's own labels", () => {
    expect(softwareChecklist(draft).map((item) => item.label)).toEqual([
      "Track picked",
      "Description written",
      "Source code address is a public https address",
      "README has 100 words",
      "Demo address is a public https address",
    ]);
  });

  test("states follow the draft: Done, Not yet, Waiting and Optional", () => {
    expect(states(softwareChecklist(draft))).toEqual({ track: "done", description: "done", source: "not-yet", readme: "waiting", demo: "optional" });
    const filled = { ...draft, repoUrl: "https://github.com/example/router", demoUrl: "https://example.com/demo" };
    expect(states(softwareChecklist(filled))).toMatchObject({ source: "done", demo: "done" });
    expect(states(softwareChecklist({ ...draft, description: "Short idea here", demoUrl: "http://example.com" }))).toMatchObject({ description: "not-yet", demo: "not-yet" });
    expect(states(softwareChecklist(EMPTY_DRAFT)).track).toBe("not-yet");
  });

  test("the state words are plain", () => {
    expect(STATE_WORDS).toEqual({ done: "Done", "not-yet": "Not yet", waiting: "Waiting", optional: "Optional" });
  });
});

describe("coding hours copy", () => {
  test("is a neutral waiting line with no number in it", () => {
    expect(CODING_HOURS_COPY.label).toBe("Coding hours");
    expect(CODING_HOURS_COPY.waiting).toContain("They do not stop you creating or submitting.");
    expect(CODING_HOURS_COPY.waiting).not.toMatch(/\d/);
    expect(CODING_HOURS_COPY.retry).toBe("Try again");
  });
});
