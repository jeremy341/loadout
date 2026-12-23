import { describe, expect, test } from "bun:test";
import { journalRow, projectRow } from "./real";
import type { DeskShip } from "@/lib/platform/review-data";

describe("real reviewer project row", () => {
  test("maps stored project declarations and Fit Gate result to the reviewer view", () => {
    const ship = {
      id: "project-id",
      seq: 100001,
      title: "Trace compiler",
      description: "A technical project.",
      capabilityStatement: "A compiler that turns trace data into a compact runtime.",
      openSourceLicense: "MIT",
      researchMode: true,
      aiUseCategories: ["research-explanation", "code-generation"],
      aiEstimatedPercent: 72,
      aiGeneratedDescription: "Generated the parser tests.",
      fitGateOutcome: "partially-eligible-scope",
      fitGateAt: new Date("2026-12-10T12:00:00Z"),
      track: "Systems",
      kind: "software",
      status: "submitted",
      repoUrl: null,
      demoUrl: null,
      isUpdate: false,
      changeNote: null,
      resubmitCount: 0,
      createdAt: new Date("2026-12-01T00:00:00Z"),
      submittedAt: null,
      firstShippedAt: null,
      reshippedAt: null,
      approvedMinutes: 0,
      reviewNote: null,
      reviewReason: null,
      bannedAt: null,
      firstPassBy: null,
      firstPassAt: null,
      firstPassNote: null,
      firstPassMinutes: null,
      triage: null,
      triageBy: null,
      triageNote: null,
      triageAt: null,
      heldAt: null,
      heldBy: null,
      holdReason: null,
      assignedTo: null,
      assignmentRemindedAt: null,
      proposedBanBy: null,
      proposedBanReason: null,
      owner: { id: "builder", displayName: "Builder", birthday: null },
      journals: [],
      claimedMinutes: 0,
      secondPassChecks: [],
      flagshipAt: null,
      facts: { claimHeartbeatAt: null, claimedAt: null },
    } as unknown as DeskShip;

    expect(projectRow(ship, () => "")).toMatchObject({
      capability_statement: "A compiler that turns trace data into a compact runtime.",
      open_source_license: "MIT",
      research_mode: true,
      ai_use_categories: ["research-explanation", "code-generation"],
      ai_estimated_percent: 72,
      ai_generated_description: "Generated the parser tests.",
      used_ai: true,
      ai_notes: "Generated the parser tests.",
      fit_gate_outcome: "partially-eligible-scope",
      fit_gate_at: "2026-12-10T12:00:00.000Z",
    });
  });
});

describe("real journal entries on an update ship", () => {
  const entry = (status: string, keptMinutes: number | null = null) =>
    ({ seq: 7, authorId: "builder", title: "", body: "Work", hours: 2, minutes: 120, keptMinutes, reviewReason: null, status, createdAt: new Date("2026-12-01T00:00:00Z"), lapseUrl: null, lapseVerified: null }) as unknown as DeskShip["journals"][number];

  test("an entry approved before is from an earlier ship while the project is reviewed again", () => {
    expect(journalRow({ seq: 100001, status: "submitted" }, entry("approved", 90)).earlier_ship).toBe(true);
    expect(journalRow({ seq: 100001, status: "second-pass" }, entry("logged")).earlier_ship).toBe(false);
  });

  test("on an approved project every entry is that ship's own", () => {
    expect(journalRow({ seq: 100001, status: "approved" }, entry("approved", 120)).earlier_ship).toBe(false);
  });
});

test("a builder who declared no AI reads as not using AI", () => {
  const ship = { aiUseCategories: ["no-ai"], aiEstimatedPercent: null, aiGeneratedDescription: null } as unknown as DeskShip;
  const row = projectRow({ ...(ship as object), owner: { id: "b", displayName: "B", birthday: null }, journals: [], facts: {}, secondPassChecks: [], createdAt: new Date(), status: "submitted", track: "Tools" } as unknown as DeskShip, () => "");
  expect(row.used_ai).toBe(false);
});
