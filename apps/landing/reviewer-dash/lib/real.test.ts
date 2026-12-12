import { describe, expect, test } from "bun:test";
import { projectRow } from "./real";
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
      facts: { claimHeartbeatAt: null, claimedAt: null },
    } as unknown as DeskShip;

    expect(projectRow(ship, () => "")).toMatchObject({
      capability_statement: "A compiler that turns trace data into a compact runtime.",
      open_source_license: "MIT",
      research_mode: true,
      ai_use_categories: ["research-explanation", "code-generation"],
      ai_estimated_percent: 72,
      ai_generated_description: "Generated the parser tests.",
      fit_gate_outcome: "partially-eligible-scope",
      fit_gate_at: "2026-12-10T12:00:00.000Z",
    });
  });
});
