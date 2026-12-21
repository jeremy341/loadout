// Review fields (21 Dec 2026): owners add questions to the review form; required ones must be answered to approve.
import { describe, expect, it } from "bun:test";
import { answersFromAudit, checkFieldDraft, fieldsForTrack, optionsFromText, readFieldAnswers, type ReviewField } from "./review-fields";

const TRACKS = ["Tools", "Systems", "Compute", "Hardware"];
const field = (over: Partial<ReviewField>): ReviewField => ({ id: "f1", label: "Ran it", help: "", kind: "checkbox", options: [], required: false, tracks: [], position: 0, archived: false, ...over });
const draft = (over: Partial<Parameters<typeof checkFieldDraft>[0]>) => checkFieldDraft({ label: "Ran it", help: "", kind: "checkbox", options: [], required: false, tracks: [], ...over }, TRACKS);

describe("checkFieldDraft", () => {
  it("takes a plain checkbox and tidies its label", () => {
    const checked = draft({ label: "  Ran   it  " });
    expect(checked).toEqual({ ok: true, value: { label: "Ran it", help: "", kind: "checkbox", options: [], required: false, tracks: [] } });
  });

  it("refuses a blank label, an unknown type and an unknown track", () => {
    expect(draft({ label: " " }).ok).toBe(false);
    expect(draft({ kind: "date" }).ok).toBe(false);
    expect(draft({ tracks: ["Music"] }).ok).toBe(false);
  });

  it("needs two different options for a choice field and drops options on other types", () => {
    expect(draft({ kind: "select", options: ["Yes"] }).ok).toBe(false);
    expect(draft({ kind: "select", options: ["Yes", "Yes"] }).ok).toBe(false);
    const ok = draft({ kind: "select", options: ["Yes", "No"] });
    expect(ok.ok && ok.value.options).toEqual(["Yes", "No"]);
    const text = draft({ kind: "text", options: ["Yes", "No"] });
    expect(text.ok && text.value.options).toEqual([]);
  });

  it("reads options one a line, without blanks or repeats", () => {
    expect(optionsFromText("Yes\n\n No \nYes\r\nMaybe")).toEqual(["Yes", "No", "Maybe"]);
  });
});

describe("fieldsForTrack", () => {
  it("asks fields for every track and the ship's own, in order, and never archived ones", () => {
    const fields = [
      field({ id: "b", label: "B", position: 2 }),
      field({ id: "hw", label: "Wiring", position: 1, tracks: ["Hardware"] }),
      field({ id: "a", label: "A", position: 0 }),
      field({ id: "old", label: "Old", archived: true }),
    ];
    expect(fieldsForTrack(fields, "Hardware").map((f) => f.id)).toEqual(["a", "hw", "b"]);
    expect(fieldsForTrack(fields, "Tools").map((f) => f.id)).toEqual(["a", "b"]);
    expect(fieldsForTrack(fields, null).map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("readFieldAnswers", () => {
  const asked = [
    field({ id: "ran", label: "Ran it", kind: "checkbox", required: true }),
    field({ id: "hrs", label: "Hours seen", kind: "number" }),
    field({ id: "q", label: "Quality", kind: "select", options: ["Good", "Poor"] }),
  ];
  const form = (values: Record<string, string>) => (name: string) => values[name] ?? "";

  it("needs a required field to approve, but not for other verdicts", () => {
    const refused = readFieldAnswers(asked, form({}), true);
    expect(refused).toEqual({ ok: false, message: 'Tick "Ran it" to approve.', field: "field_ran" });
    expect(readFieldAnswers(asked, form({}), false)).toEqual({ ok: true, value: [] });
  });

  it("keeps answers with their labels and leaves blanks out", () => {
    const read = readFieldAnswers(asked, form({ field_ran: "1", field_q: "Good" }), true);
    expect(read).toEqual({ ok: true, value: [
      { id: "ran", label: "Ran it", kind: "checkbox", value: "yes" },
      { id: "q", label: "Quality", kind: "select", value: "Good" },
    ] });
  });

  it("refuses a number that is not one and a choice that is not offered", () => {
    expect(readFieldAnswers(asked, form({ field_ran: "1", field_hrs: "lots" }), true).ok).toBe(false);
    expect(readFieldAnswers(asked, form({ field_ran: "1", field_q: "Great" }), true).ok).toBe(false);
  });
});

describe("answersFromAudit", () => {
  it("keeps well-formed answers and drops the rest", () => {
    expect(answersFromAudit([{ id: "a", label: "A", kind: "text", value: "x" }, { id: 1 }, null, "x"])).toEqual([{ id: "a", label: "A", kind: "text", value: "x" }]);
    expect(answersFromAudit(undefined)).toEqual([]);
  });
});
