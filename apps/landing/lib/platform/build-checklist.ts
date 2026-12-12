// The tick lists on the New project screen: what the build check will look at. The wording is kept here, away from the page, so each
// line has a unit test. Every item says its state in words. Nothing here is a requirement of creating a project: the checks run
// again before a project is submitted (ship-gate.ts), and this module does not change them.
import { checkLinkUrl } from "./profile";
import { MIN_README_WORDS } from "./readme";
import { kindOfTrack } from "./projects";
import type { WizardDraft } from "./wizard";

export type ChecklistState = "done" | "not-yet" | "waiting" | "optional";
export type ChecklistItem = { id: string; label: string; state: ChecklistState };

// The words for each state. "Not yet" is a to do, never an error, so it has no cross and no alarm colour.
export const STATE_WORDS: Record<ChecklistState, string> = {
  done: "Done",
  "not-yet": "Not yet",
  waiting: "Waiting",
  optional: "Optional",
};

// Provisional: the ship minimum for a description (DESCRIPTION_MIN in ship.ts) and the README word count (MIN_README_WORDS) are
// working values, not final policy.
const SHIP_DESCRIPTION_MIN = 40;

// The four Hardware build files. None can be met while a project is being created, so each reads "Not yet" there. Provisional
// wording: the owner has not signed off the labels, and the ship gate does not check the STEP, CAD or README image items yet.
export const HARDWARE_BUILD_FILES = [
  { id: "bom", label: "Bill of materials" },
  { id: "step-file", label: "STEP file of the parts" },
  { id: "cad-source", label: "CAD source, or an Onshape link" },
  { id: "readme-image", label: "README with an image" },
] as const;

export function hardwareChecklist(): ChecklistItem[] {
  return HARDWARE_BUILD_FILES.map((file) => ({ ...file, state: "not-yet" }));
}

const linkState = (value: string, label: string): ChecklistState | "empty" => {
  if (value.trim() === "") return "empty";
  return checkLinkUrl(value, label).ok ? "done" : "not-yet";
};

// Software lines use the ship gate's own labels, word for word, so the two screens say the same thing.
export function softwareChecklist(draft: WizardDraft): ChecklistItem[] {
  const source = linkState(draft.repoUrl, "source link");
  const demo = linkState(draft.demoUrl, "demo link");
  return [
    { id: "track", label: "Track picked", state: kindOfTrack(draft.track) ? "done" : "not-yet" },
    { id: "description", label: "Description written", state: draft.description.trim().length >= SHIP_DESCRIPTION_MIN ? "done" : "not-yet" },
    { id: "source", label: "Source code address is a public https address", state: source === "done" ? "done" : "not-yet" },
    { id: "readme", label: `README has ${MIN_README_WORDS} words`, state: "waiting" },
    { id: "demo", label: "Demo address is a public https address", state: demo === "empty" ? "optional" : demo },
  ];
}

// What the check step lists for a draft: the hardware build files for Hardware, the software lines for anything else.
export function checklistFor(draft: WizardDraft): ChecklistItem[] {
  return kindOfTrack(draft.track) === "hardware" ? hardwareChecklist() : softwareChecklist(draft);
}

// The copy around the lists and the coding-hours row. Draft wording from the flow spec; none of it is final until the owner signs it
// off.
export const CHECKLIST_COPY = {
  hardwareIntro: "Hardware projects are checked on their build files, not on a video link. You add these before you submit. None of them are needed to create the project.",
  checkHeading: "What the build check looks at",
  checkNote: "Creating the project does not need these. They are checked before you submit.",
} as const;

export const CODING_HOURS_COPY = {
  label: "Coding hours",
  waiting: "Waiting to connect. Optional. Your coding hours will show here once they are connected. They do not stop you creating or submitting.",
  failed: "The last check did not get an answer.",
  retry: "Try again",
} as const;
