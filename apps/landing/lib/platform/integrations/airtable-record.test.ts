import { describe, expect, test } from "bun:test";
import { submissionRecord, type SubmissionSource } from "./airtable-record";

const source = (over: Partial<SubmissionSource> = {}): SubmissionSource => ({
  project: {
    status: "approved",
    bannedAt: null,
    rejectedAt: null,
    heldAt: null,
    repoUrl: "https://github.com/example-owner/tool",
    demoUrl: "https://tool.example",
    description: "A small tool.",
  },
  submitter: { email: "builder@example.com", bannedAt: null, hackatimeUserId: "42" },
  newApprovedMinutes: 620,
  teamNames: ["Builder"],
  auditNote: "TECHNICAL FEATURES: A parser.\nDEFLATION REASON: \nAGE JUSTIFICATION: \nNOTES: Ran the demo.",
  ...over,
});

const built = (over: Partial<SubmissionSource> = {}) => {
  const record = submissionRecord(source(over));
  if (!record.ok) throw new Error(record.reason);
  return record;
};

describe("Airtable submission record", () => {
  test("maps what LOADOUT holds and is marked provisional", () => {
    const record = built();
    expect(record.provisional).toBe(true);
    expect(record.fields).toEqual({
      "Code URL": "https://github.com/example-owner/tool",
      "Playable URL": "https://tool.example",
      Description: "A small tool.",
      "GitHub Username": "example-owner",
      Email: "builder@example.com",
      "Optional - Override Hours Spent": 10.3,
      "Justification - Specific Technical Features": "A parser.",
      "Justification - Additional Justification": "Ran the demo.",
      "Justification - Submitter Hackatime ID": "42",
    });
  });
  test("names the columns it cannot fill, and never sets one of them or an automation column", () => {
    const record = built();
    const unfilled = record.unfilled.map((entry) => entry.field);
    for (const field of ["First Name", "Last Name", "Birthday", "Address (Line 1)", "Country", "Screenshot"] as const) {
      expect(unfilled).toContain(field);
      expect(record.fields[field]).toBeUndefined();
    }
    expect(Object.keys(record.fields).some((name) => name.startsWith("Automation"))).toBe(false);
  });
  test("fills the name, birthday, address and date ranges the caller opened", () => {
    const record = built({
      legalName: { first: "Sam", last: "Lee" },
      birthday: "2010-05-05",
      address: { line1: "9 Lane", line2: null, city: "Oslo", region: null, postcode: "0150", country: "NO" },
      hackatimeRanges: "tool 7/1/2026-7/3/2026",
    });
    expect(record.fields).toMatchObject({
      "First Name": "Sam",
      "Last Name": "Lee",
      Birthday: "2010-05-05",
      "Address (Line 1)": "9 Lane",
      City: "Oslo",
      Country: "NO",
      "ZIP / Postal Code": "0150",
      "Justification - Hackatime Project Name(s) + Date Range(s)": "tool 7/1/2026-7/3/2026",
    });
    expect(record.unfilled.map((entry) => entry.field)).toEqual(["Screenshot"]);
  });
  test("adds the team, duplicate, lapse and journal columns when there is something to say", () => {
    const record = built({
      teamNames: ["Ada", "Bo", "Ada"],
      duplicateNote: "Also shipped elsewhere.",
      lapseUrls: ["https://lapse.example/a", "https://lapse.example/a", "https://lapse.example/b"],
      journalUrl: "https://loadout.example/journals/p/t",
    });
    expect(record.fields["Optional - Override Duplicate Justification"]).toBe("Team project with one record per person, each with their own hours. Team: Ada, Bo. Also shipped elsewhere.");
    expect(record.fields["Justification - Lapse Links, comma-separated"]).toBe("https://lapse.example/a, https://lapse.example/b");
    expect(record.fields["Justification - Alternate Tracking Method"]).toBe("https://loadout.example/journals/p/t");
  });
  test("reports missing values instead of sending blanks or a stand-in email", () => {
    const record = built({
      project: { ...source().project, repoUrl: null, demoUrl: " ", description: null },
      submitter: { email: "hca-abc-123@users.invalid", bannedAt: null },
      auditNote: "",
    });
    const unfilled = record.unfilled.map((entry) => entry.field);
    for (const field of ["Code URL", "Playable URL", "Description", "GitHub Username", "Email", "Justification - Specific Technical Features"] as const) {
      expect(unfilled).toContain(field);
      expect(record.fields).not.toHaveProperty([field]);
    }
  });
  test("builds nothing for a project or person that may not be submitted", () => {
    const project = source().project;
    expect(submissionRecord(source({ project: { ...project, status: "second-pass" } }))).toEqual({ ok: false, reason: "not_approved" });
    expect(submissionRecord(source({ project: { ...project, rejectedAt: new Date() } }))).toEqual({ ok: false, reason: "not_approved" });
    expect(submissionRecord(source({ project: { ...project, bannedAt: new Date() } }))).toEqual({ ok: false, reason: "banned" });
    expect(submissionRecord(source({ submitter: { email: "a@example.com", bannedAt: new Date() } }))).toEqual({ ok: false, reason: "banned" });
    expect(submissionRecord(source({ project: { ...project, heldAt: new Date() } }))).toEqual({ ok: false, reason: "held" });
  });
});
