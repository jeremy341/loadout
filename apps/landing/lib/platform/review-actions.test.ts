// Focused tests for the review desk's database actions. The actions are "use server", so the database, the session and the
// single-ship loader are mocked here and the writes they attempt are inspected. Every assertion is about a defect fix: the
// Person-row lock before a balance read, the guarded assignment columns, the audit row, or the server-side audit-note gate.
import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

type Call = { name: string; args: unknown[] };
const calls: Call[] = [];
const record = (name: string, args: unknown[]) => { calls.push({ name, args }); };
const call = (name: string) => calls.find((entry) => entry.name === name);
const callsOf = (name: string) => calls.filter((entry) => entry.name === name);
const indexOf = (name: string) => calls.findIndex((entry) => entry.name === name);

let ship: Record<string, unknown>;
// The last "review.rerun" audit row the throttle reads; null means none recently.
let recentRerun: { createdAt: Date } | null = null;
let viewer: Record<string, unknown>;

const revalidatePath = mock(() => {});
mock.module("next/cache", () => ({ revalidatePath }));

// The count a guarded project write reports. A stale write reports 0; a test sets it for one call and the next test restores 1.
let projectUpdateCount = 1;

const tx = {
  $queryRaw: mock(async (strings: TemplateStringsArray, ...values: unknown[]) => { record("$queryRaw", [strings.join("?"), ...values]); return []; }),
  project: {
    updateMany: mock(async (args: unknown) => { record("project.updateMany", [args]); return { count: projectUpdateCount }; }),
    count: mock(async (args: unknown) => { record("project.count", [args]); return 1; }),
    // The stored Era base read at final approval (era-points.ts eraBaseForApproval): none stored.
    findUnique: mock(async (args: unknown) => { record("project.findUnique", [args]); return null; }),
  },
  journalEntry: { updateMany: mock(async (args: unknown) => { record("journalEntry.updateMany", [args]); return { count: 1 }; }) },
  // No owner-granted self-review exception unless a test says so (self-review.ts).
  selfReviewException: { findFirst: mock(async () => null) },
  evidenceFlagDismissal: {
    findUnique: mock(async (args: unknown) => { record("evidenceFlagDismissal.findUnique", [args]); return null; }),
    create: mock(async (args: unknown) => { record("evidenceFlagDismissal.create", [args]); return {}; }),
  },
  reviewPayout: { create: mock(async (args: unknown) => { record("reviewPayout.create", [args]); return {}; }), findMany: mock(async () => []) },
  // No owner has saved pay, so the verdicts use the default rates (pay-settings.ts).
  paySetting: { findUnique: mock(async () => null) },
  ledgerEntry: {
    aggregate: mock(async (args: unknown) => { record("ledgerEntry.aggregate", [args]); return { _sum: { amountOre: 0 } }; }),
    create: mock(async (args: unknown) => { record("ledgerEntry.create", [args]); return {}; }),
    findMany: mock(async (args: unknown) => { record("ledgerEntry.findMany", [args]); return []; }),
  },
  auditEvent: {
    create: mock(async (args: unknown) => { record("auditEvent.create", [args]); return {}; }),
    findFirst: mock(async (args: unknown) => { record("auditEvent.findFirst", [args]); return recentRerun; }),
    count: mock(async () => 0),
  },
  // The final-pass read for a missing fraud score (fraud/no-score.ts): no score row and no skip.
  fraudCheck: { findFirst: mock(async () => null) },
  // The ban read (project-credit-data.ts bannedAmong): nobody in these tests is banned.
  person: { findMany: mock(async (args: unknown) => { record("person.findMany", [args]); return []; }) },
  $transaction: mock(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
};
const realDb = await import("./db");
const realSession = await import("./session");
const realReviewData = await import("./review-data");

mock.module("./db", () => ({ ...realDb, db: () => tx as never }));

const requireAccess = mock(async () => viewer);
mock.module("./session", () => ({ ...realSession, requireAccess }));
mock.module("./review-data", () => ({
  ...realReviewData,
  loadDeskShip: mock(async () => ship),
  minutesOf: (hours: number) => Math.round(hours * 60),
}));

// The three readers "Re-run the evidence" calls. They record the call; failRerun makes one of them throw.
let failRerun: string | null = null;
const realHackatime = await import("./hackatime/data");
const realDoubleDip = await import("./fraud/double-dip-data");
const realPrecheck = await import("./fraud/precheck-data");
const reader = (name: string) => async (...args: unknown[]) => {
  record(name, args);
  if (failRerun === name) throw new Error("down");
  return { ok: true };
};
mock.module("./hackatime/data", () => ({ ...realHackatime, syncPerson: reader("syncPerson") }));
mock.module("./fraud/double-dip-data", () => ({ ...realDoubleDip, runDoubleDipCheck: reader("runDoubleDipCheck") }));
mock.module("./fraud/precheck-data", () => ({ ...realPrecheck, precheckOne: reader("precheckOne") }));
// One marathon day on the ship, so the flag "marathon-day:builder:2026-12-02" is there to dismiss.
const realFlagsData = await import("./fraud/evidence-flags-data");
mock.module("./fraud/evidence-flags-data", () => ({
  ...realFlagsData,
  flagInputFor: async () => ({
    projectId: "p1",
    input: { kind: "software", journals: [], days: [{ personId: "builder", day: "2026-12-02", seconds: 13 * 3600 }], linked: new Set(["builder"]), otherEntries: [], names: new Map() },
  }),
}));

// The owners' review questions: none unless a test sets some.
let reviewFields: import("./review-fields").ReviewField[] = [];
const realFieldsData = await import("./review-fields-data");
mock.module("./review-fields-data", () => ({ ...realFieldsData, listReviewFields: async () => reviewFields }));

// What the desk would send (review-notify.ts, tested against a database in review-notify.db.test.ts).
const realNotify = await import("./review-notify");
mock.module("./review-notify", () => ({ ...realNotify, notifyVerdict: async (input: unknown) => { record("notifyVerdict", [input]); } }));

// Bun's module mocks are process-wide: restore them after this file so sibling tests import the real session/db modules.
afterAll(() => mock.restore());

const A = await import("./review-actions");
const IDLE = { status: "idle" } as const;
const REASON = "Owner decision after checking the evidence on the project and the ledger.";

const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms);

function makeViewer(over: Record<string, unknown> = {}) {
  return {
    id: "rev",
    displayName: "Rev",
    access: { isOwner: false, isReviewer: true, canSecondPass: false, reviewQueues: "both" },
    ...over,
  };
}

function makeShip(over: Record<string, unknown> = {}) {
  const journals = [
    { id: "j1", seq: 1, title: "Journal", body: "Work", hours: 10, minutes: 600, status: "logged", reviewAction: "approve-all", keptMinutes: 600, reviewReason: null, authorId: "builder", createdAt: ago(60_000) },
  ];
  const facts = {
    ownerId: "builder", kind: "software", status: "in-review", heldAt: null, heldBy: null,
    claimedBy: "rev", claimedAt: ago(2 * 60_000), claimHeartbeatAt: ago(60_000), triage: null,
    assignedTo: null, reshippedAt: null, proposedBanBy: null, collaboratorIds: [], pendingInviteIds: [],
  };
  return {
    id: "p1", seq: 100001, title: "A ship", description: null, track: "Tools", kind: "software",
    status: "in-review", repoUrl: null, demoUrl: null, isUpdate: false, changeNote: null, resubmitCount: 0,
    createdAt: ago(86_400_000), submittedAt: ago(60 * 60_000), firstShippedAt: ago(60 * 60_000), reshippedAt: null,
    approvedMinutes: 0, reviewNote: null, reviewReason: null, bannedAt: null, firstPassBy: null, firstPassAt: null,
    firstPassNote: null, firstPassMinutes: null, triage: null, triageBy: null, triageNote: null, triageAt: null,
    heldAt: null, heldBy: null, holdReason: null, assignedTo: null, assignmentRemindedAt: null,
    proposedBanBy: null, proposedBanReason: null,
    owner: { id: "builder", displayName: "Builder", birthday: null },
    journals, claimedMinutes: 600,
    ...over,
    // Keep the facts in sync with the top-level columns the guarded writes compare.
    facts: { ...facts, ...(over.facts as Record<string, unknown> ?? {}) },
  };
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  fd.set("ship", "100001");
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

function auditActions(): string[] {
  return callsOf("auditEvent.create").map((entry) => String((entry.args[0] as { data: { action: string } }).data.action));
}

function fullAuditNote(over: Partial<Record<"TECHNICAL FEATURES" | "DEFLATION REASON" | "AGE JUSTIFICATION" | "NOTES", string>> = {}): string {
  return buildAuditNote({
    "TECHNICAL FEATURES": "a concrete description of the features I checked",
    "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
    "AGE JUSTIFICATION": "The builder was under 19 when they shipped and is older now; an owner decides",
    NOTES: "Originality and technical depth were checked against the repo and demo",
    ...over,
  });
}

beforeEach(() => {
  calls.length = 0;
  ship = makeShip();
  viewer = makeViewer();
  recentRerun = null;
  failRerun = null;
  revalidatePath.mockClear();
  (tx.$queryRaw as ReturnType<typeof mock>).mockImplementation(async (strings: TemplateStringsArray, ...values: unknown[]) => { record("$queryRaw", [strings.join("?"), ...values]); return []; });
  (tx.project.updateMany as { mockImplementation: (fn: (args: unknown) => Promise<unknown>) => void }).mockImplementation(async (args: unknown) => { record("project.updateMany", [args]); return { count: projectUpdateCount }; });
  (tx.ledgerEntry.aggregate as { mockImplementation: (fn: (args: unknown) => Promise<unknown>) => void }).mockImplementation(async (args: unknown) => { record("ledgerEntry.aggregate", [args]); return { _sum: { amountOre: 0 } }; });
  requireAccess.mockImplementation(async () => viewer);
});

describe("claim, pick up, release and heartbeat", () => {
  it("claimShip guards on the assignment columns and writes an audit row", async () => {
    ship = makeShip({ facts: { claimedBy: null, claimedAt: null, claimHeartbeatAt: null } });
    const result = await A.claimShip(IDLE, form({}));
    expect(result.status).toBe("saved");
    const where = (call("project.updateMany")?.args[0] as { where: Record<string, unknown> }).where;
    expect(where).toHaveProperty("assignedTo", null);
    expect(where).toHaveProperty("reshippedAt", null);
    expect(auditActions()).toContain("review.claim");
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("pickUpShip guards on the assignment columns and writes an audit row", async () => {
    ship = makeShip({ status: "submitted", facts: { status: "submitted", claimedBy: null, claimedAt: null, claimHeartbeatAt: null } });
    const result = await A.pickUpShip(IDLE, form({}));
    expect(result.status).toBe("saved");
    const where = (call("project.updateMany")?.args[0] as { where: Record<string, unknown> }).where;
    expect(where).toHaveProperty("assignedTo", null);
    expect(where).toHaveProperty("reshippedAt", null);
    expect(auditActions()).toContain("review.pickup");
  });

  it("heartbeat guards on the assignment columns, revalidates and writes an audit row", async () => {
    const result = await A.heartbeat(IDLE, form({}));
    expect(result.status).toBe("saved");
    const where = (call("project.updateMany")?.args[0] as { where: Record<string, unknown> }).where;
    expect(where).toHaveProperty("assignedTo", null);
    expect(where).toHaveProperty("reshippedAt", null);
    expect(auditActions()).toContain("review.heartbeat");
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("releaseClaim writes an audit row", async () => {
    const result = await A.releaseClaim(IDLE, form({}));
    expect(result.status).toBe("saved");
    expect(auditActions()).toContain("review.release_claim");
  });

  it("claimShip takes over a claim past its hard limit even while its heartbeat is fresh", async () => {
    ship = makeShip({ facts: { claimedBy: "someone-else", claimedAt: ago(5 * 3_600_000), claimHeartbeatAt: ago(1000) } });
    const result = await A.claimShip(IDLE, form({}));
    expect(result.status).toBe("saved");
    const where = JSON.stringify((call("project.updateMany")?.args[0] as { where: unknown }).where);
    expect(where).toContain('"claimedAt":{"lte"');
  });
});

describe("LOADOUT Fit Gate outcome", () => {
  it("records the outcome separately without changing status or touching the ledger", async () => {
    ship = makeShip({
      status: "submitted",
      fitGateOutcome: null,
      facts: { status: "submitted", claimedBy: null, claimedAt: null, claimHeartbeatAt: null },
    });

    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));

    expect(result.status).toBe("saved");
    const update = call("project.updateMany")?.args[0] as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(update.where).toMatchObject({ id: "p1", status: "submitted", fitGateOutcome: null });
    expect(update.data.fitGateOutcome).toBe("fits-loadout");
    expect(update.data.fitGateAt).toBeInstanceOf(Date);
    expect(update.data).not.toHaveProperty("status");
    expect(auditActions()).toContain("review.fit_gate");
    expect(callsOf("ledgerEntry.create")).toHaveLength(0);
    expect(callsOf("reviewPayout.create")).toHaveLength(0);
  });

  it("refuses an outcome not listed in FIT_GATE_OUTCOMES without writing", async () => {
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "approved" }));

    expect(result.status).toBe("error");
    expect(callsOf("project.updateMany")).toHaveLength(0);
    expect(callsOf("auditEvent.create")).toHaveLength(0);
  });
});

describe("LOADOUT Fit Gate refusals", () => {
  // Each refusal must leave the ship, the audit trail and the ledger untouched.
  function expectNoWrite() {
    expect(callsOf("project.updateMany")).toHaveLength(0);
    expect(callsOf("auditEvent.create")).toHaveLength(0);
    expect(callsOf("ledgerEntry.create")).toHaveLength(0);
  }

  it("refuses a viewer who is not a reviewer", async () => {
    viewer = makeViewer({ access: { isOwner: false, isReviewer: false, canSecondPass: false, reviewQueues: "both" } });
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));
    expect(result.status).toBe("error");
    expectNoWrite();
  });

  it("refuses the builder and a collaborator on their own ship", async () => {
    ship = makeShip({ facts: { ownerId: "rev" } });
    expect((await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }))).status).toBe("error");
    ship = makeShip({ facts: { collaboratorIds: ["rev"] } });
    expect((await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }))).status).toBe("error");
    expectNoWrite();
  });

  it("refuses a held ship", async () => {
    ship = makeShip({ facts: { heldAt: ago(1000) } });
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));
    expect(result).toMatchObject({ status: "error", message: "This project is on hold." });
    expectNoWrite();
  });

  it("refuses a ship that has already moved past the Fit Gate stage", async () => {
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));
    expect(result.status).toBe("error");
    expectNoWrite();
  });

  it("refuses a ship another reviewer is holding", async () => {
    ship = makeShip({ status: "in-review", facts: { status: "in-review", claimedBy: "someone-else", claimedAt: ago(60_000), claimHeartbeatAt: ago(1000) } });
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));
    expect(result).toMatchObject({ status: "error", message: "Another reviewer is already reviewing this." });
    expectNoWrite();
  });

  it("writes only while the claim and reservation it checked still stand", async () => {
    const reshippedAt = ago(60_000);
    ship = makeShip({
      status: "in-review",
      assignedTo: "rev",
      reshippedAt,
      fitGateOutcome: null,
      fitGateAt: null,
      facts: { status: "in-review", claimedBy: "rev", claimedAt: ago(60_000), claimHeartbeatAt: ago(1000), assignedTo: "rev", reshippedAt },
    });
    expect((await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }))).status).toBe("saved");
    const update = call("project.updateMany")?.args[0] as { where: Record<string, unknown> };
    expect(update.where).toEqual({ id: "p1", status: "in-review", claimedBy: "rev", assignedTo: "rev", reshippedAt, fitGateOutcome: null, fitGateAt: null, archivedAt: null, rejectedAt: null });
  });

  it("refuses a ship reserved for the reviewer who asked for changes", async () => {
    viewer = makeViewer({ access: { isOwner: false, isReviewer: true, canSecondPass: false, reviewQueues: "both" } });
    ship = makeShip({ status: "submitted", facts: { status: "submitted", claimedBy: null, claimedAt: null, claimHeartbeatAt: null, assignedTo: "someone-else", reshippedAt: ago(60_000) } });
    const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "fits-loadout" }));
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("reserved for the reviewer") });
    expectNoWrite();
  });

  it("reports a stale write as a conflict and records no audit row", async () => {
    projectUpdateCount = 0;
    try {
      const result = await A.recordFitGateOutcome(IDLE, form({ outcome: "not-eligible" }));
      expect(result).toMatchObject({ status: "error" });
      expect(callsOf("project.updateMany")).toHaveLength(1);
      expect(callsOf("auditEvent.create")).toHaveLength(0);
    } finally {
      projectUpdateCount = 1;
    }
  });
});

describe("journal decisions", () => {
  it("decideJournal writes an audit row", async () => {
    const result = await A.decideJournal(IDLE, form({ journalId: "j1", hours: "4", action: "partial" }));
    // 4h of 10h needs a reason, so give one and retry.
    expect(result.status).toBe("error");
    calls.length = 0;
    const ok = await A.decideJournal(IDLE, form({ journalId: "j1", hours: "4", action: "partial", reason: "The last hours were not verifiable from the commits." }));
    expect(ok.status).toBe("saved");
    expect(auditActions()).toContain("review.journal");
  });
});

describe("clawback balance reads", () => {
  it("unshipProject takes the Person-row lock before reading the confirmed balance", async () => {
    ship = makeShip({ status: "approved", approvedMinutes: 600, facts: { status: "approved" } });
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    (tx.ledgerEntry.aggregate as { mockImplementation: (fn: (args: unknown) => Promise<unknown>) => void }).mockImplementation(async (args: unknown) => {
      record("ledgerEntry.aggregate", [args]);
      const where = (args as { where: { personId?: string; projectId?: string; status: string } }).where;
      return { _sum: { amountOre: where.status === "confirmed" && !where.projectId ? 120 : 100 } };
    });
    const result = await A.unshipProject(IDLE, form({ reason: REASON }));
    expect(result.status).toBe("saved");
    const lock = call("$queryRaw");
    expect(lock).toBeDefined();
    expect(String(lock?.args[0])).toContain("Person");
    expect(String(lock?.args[0])).toContain("FOR UPDATE");
    expect(lock?.args).toContain("builder");
    const balanceRead = callsOf("ledgerEntry.aggregate").find((entry) => {
      const where = (entry.args[0] as { where: { personId?: string; projectId?: string; status: string } }).where;
      return where.status === "confirmed" && !where.projectId;
    });
    expect(balanceRead).toBeDefined();
    expect(indexOf("$queryRaw")).toBeLessThan(calls.indexOf(balanceRead!));
  });

  it("correctApprovedHours clamps a clawback to the confirmed balance and records the shortfall", async () => {
    ship = makeShip({ status: "approved", approvedMinutes: 600, facts: { status: "approved" } });
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    (tx.ledgerEntry.aggregate as { mockImplementation: (fn: (args: unknown) => Promise<unknown>) => void }).mockImplementation(async (args: unknown) => {
      record("ledgerEntry.aggregate", [args]);
      const where = (args as { where: { personId?: string; status: string } }).where;
      return { _sum: { amountOre: where.status === "confirmed" ? 40 : 0 } };
    });
    // 600 approved minutes are 100 Ore; 60 minutes are 10 Ore; the -90 Ore clawback is capped at a 40 Ore balance.
    const result = await A.correctApprovedHours(IDLE, form({ hours: "1", reason: REASON }));
    expect(result.status).toBe("saved");
    const created = (call("ledgerEntry.create")?.args[0] as { data: { amountOre: number; reason: string } }).data;
    expect(created.amountOre).toBe(-40);
    expect(created.reason).toContain("50 Ore already spent");
    const after = (call("auditEvent.create")?.args[0] as { data: { after: { shortfallOre: number; deltaOre: number } } }).data.after;
    expect(after.shortfallOre).toBe(50);
    expect(after.deltaOre).toBe(-40);
    expect(result).toMatchObject({ message: expect.stringContaining("50 Ore was already spent") });
    expect(indexOf("$queryRaw")).toBeLessThan(indexOf("ledgerEntry.create"));
  });

  it("a verdict locks the builder before it writes anything, in the order unship and correction use", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));
    expect(result.status).toBe("saved");
    expect(String(call("$queryRaw")?.args[0])).toContain("FOR UPDATE");
    expect(call("$queryRaw")?.args).toContain("builder");
    expect(indexOf("$queryRaw")).toBeLessThan(indexOf("project.updateMany"));
  });

  it("rejects an empty corrected-hours value instead of treating it as zero", async () => {
    ship = makeShip({ status: "approved", approvedMinutes: 600, facts: { status: "approved" } });
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });

    const result = await A.correctApprovedHours(IDLE, form({ hours: "", reason: REASON }));

    expect(result.status).toBe("error");
    expect(callsOf("project.updateMany")).toHaveLength(0);
    expect(callsOf("ledgerEntry.create")).toHaveLength(0);
  });

  it("correctApprovedHours leaves an upward correction unchanged", async () => {
    ship = makeShip({ status: "approved", approvedMinutes: 60, claimedMinutes: 60, facts: { status: "approved" } });
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    const result = await A.correctApprovedHours(IDLE, form({ hours: "2", reason: REASON }));
    expect(result.status).toBe("saved");
    const created = (call("ledgerEntry.create")?.args[0] as { data: { amountOre: number } }).data;
    expect(created.amountOre).toBe(10);
    expect(result).toMatchObject({ message: expect.stringContaining("Paid 10 Ore") });
  });
});

describe("reviewVerdict audit-note validation", () => {
  function verdictShip(over: Record<string, unknown> = {}) {
    return makeShip({
      status: "second-pass",
      facts: { status: "second-pass", triage: "not-fraud" },
      triage: "not-fraud",
      ...over,
    });
  }
  function verdictForm(auditNote: string): FormData {
    return form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote });
  }

  beforeEach(() => {
    viewer = makeViewer({ access: { isOwner: false, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
  });

  it("saves an approval with every required section", async () => {
    ship = verdictShip();
    const result = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote()));
    expect(result.status).toBe("saved");
    expect(auditActions()).toContain("review.verdict");
  });

  it("refuses a note missing the technical features or the additional notes", async () => {
    ship = verdictShip();
    const missingFeatures = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote({ "TECHNICAL FEATURES": "" })));
    expect(missingFeatures).toMatchObject({ status: "error", field: "technicalFeatures" });
    calls.length = 0;
    const missingNotes = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote({ NOTES: "" })));
    expect(missingNotes).toMatchObject({ status: "error", field: "notes" });
  });

  it("refuses a deflated approval without a deflation reason, derived from the kept minutes", async () => {
    const journal = makeShip().journals[0] as Record<string, unknown>;
    ship = verdictShip({ journals: [{ ...journal, reviewAction: "partial", keptMinutes: 300 }] });
    const result = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote({ "DEFLATION REASON": "" })));
    expect(result).toMatchObject({ status: "error", field: "deflationReason" });
  });

  it("refuses a note missing the age justification when the builder turned 19 since shipping", async () => {
    // The 19th birthday was 5 days ago; the ship was 10 days ago, so the builder was 18 at shipping and 19 at review.
    const birthday = new Date(NOW);
    birthday.setUTCFullYear(birthday.getUTCFullYear() - 19);
    birthday.setUTCDate(birthday.getUTCDate() - 5);
    ship = verdictShip({
      owner: { id: "builder", displayName: "Builder", birthday },
      firstShippedAt: new Date(NOW - 10 * 86_400_000),
    });
    const missing = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote({ "AGE JUSTIFICATION": "" })));
    expect(missing).toMatchObject({ status: "error", field: "ageJustification" });
    calls.length = 0;
    const saved = await A.reviewVerdict(IDLE, verdictForm(fullAuditNote()));
    expect(saved.status).toBe("saved");
  });
});

// A clawback stops at the builder's balance, so the ledger can still hold Ore for a ship above what its approved minutes
// are worth. Raising the hours again must not pay that Ore a second time.
describe("Ore a clawback could not take back", () => {
  const ownerViewer = () => makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
  const shipHolds = (ore: number) =>
    (tx.ledgerEntry.aggregate as { mockImplementation: (fn: (args: unknown) => Promise<unknown>) => void }).mockImplementation(async (args: unknown) => {
      record("ledgerEntry.aggregate", [args]);
      const where = (args as { where: { projectId?: string; status: string } }).where;
      return { _sum: { amountOre: where.projectId && where.status === "confirmed" ? ore : 0 } };
    });
  const written = () => callsOf("ledgerEntry.create").map((entry) => (entry.args[0] as { data: { amountOre: number } }).data.amountOre);
  const approve = () => A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));

  it("an upward correction pays only what the ledger no longer holds", async () => {
    // 100 Ore were paid for 10 hours, the correction to 1 hour took back 40 and left 60 with the builder.
    ship = makeShip({ status: "approved", approvedMinutes: 60, claimedMinutes: 600, facts: { status: "approved" } });
    viewer = ownerViewer();
    shipHolds(60);
    const result = await A.correctApprovedHours(IDLE, form({ hours: "10", reason: REASON }));
    expect(result.status).toBe("saved");
    expect(written()).toEqual([40]);
    expect(result.status === "saved" && result.message).toContain("Paid 40 Ore");
  });

  it("approving again after an unship does not pay the spent Ore twice", async () => {
    viewer = ownerViewer();
    ship = makeShip({ status: "second-pass", approvedMinutes: 0, facts: { status: "second-pass" } });
    shipHolds(100);
    expect((await approve()).status).toBe("saved");
    expect(written()).toEqual([]);
    const after = (call("auditEvent.create")?.args[0] as { data: { after: { ore: number } } }).data.after;
    expect(after.ore).toBe(0);
  });
});

describe("verdict routing, parking and reviewer pay (plans step 2.1, 2.3, 2.7)", () => {
  const payouts = () => callsOf("reviewPayout.create").map((entry) => (entry.args[0] as { data: Record<string, unknown> }).data);
  const statusWritten = () => (callsOf("project.updateMany").map((entry) => (entry.args[0] as { data: { status?: string } }).data.status).find((s) => s !== undefined));
  const ownerViewer = () => makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });

  it("a first-pass approval parks the ship at fraud-review, not in the second pass, and pays the reviewer 2 Ore pending", async () => {
    viewer = makeViewer();
    ship = makeShip();
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));
    expect(result.status).toBe("saved");
    expect(statusWritten()).toBe("fraud-review");
    expect(payouts()).toEqual([{ reviewerId: "rev", projectId: "p1", kind: "first-pass-approve", amountOre: 2, status: "pending" }]);
    expect(result.status === "saved" && result.message).toContain("Parked");
  });

  it("a first-pass hardware approval goes straight to the second pass, with its Ore still pending", async () => {
    viewer = makeViewer();
    ship = makeShip({ kind: "hardware", track: "Hardware" });
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));
    expect(result.status).toBe("saved");
    expect(statusWritten()).toBe("second-pass");
    expect(payouts()).toEqual([{ reviewerId: "rev", projectId: "p1", kind: "first-pass-approve", amountOre: 2, status: "pending" }]);
  });

  it("a second-pass approval needs no fraud triage and pays the final reviewer 2 Ore", async () => {
    viewer = makeViewer({ access: { isOwner: false, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass", triage: null } });
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));
    expect(result.status).toBe("saved");
    expect(statusWritten()).toBe("approved");
    expect(payouts()).toEqual([{ reviewerId: "rev", projectId: "p1", kind: "approve", amountOre: 2, status: "pending" }]);
  });

  it("needs changes pays 1 Ore at either stage", async () => {
    ship = makeShip();
    const result = await A.reviewVerdict(IDLE, form({ verdict: "needs_changes", note: "The README is missing the build steps.", reasonCode: "readme" }));
    expect(result.status).toBe("saved");
    expect(payouts()).toEqual([{ reviewerId: "rev", projectId: "p1", kind: "needs-changes", amountOre: 1, status: "pending" }]);
  });

  it("a first-pass ban is only a proposal and pays nothing", async () => {
    ship = makeShip();
    const result = await A.reviewVerdict(IDLE, form({ verdict: "ban", note: "The commits were copied from another project." }));
    expect(result.status).toBe("saved");
    expect(statusWritten()).toBe("second-pass");
    expect(payouts()).toEqual([]);
  });

  it("an owner's confirmed ban pays 2 Ore; a final reviewer who is not an owner cannot confirm one", async () => {
    viewer = ownerViewer();
    ship = makeShip({ status: "second-pass", proposedBanBy: "rev", facts: { status: "second-pass", proposedBanBy: "rev", triage: null, claimedBy: "rev" } });
    const confirmed = await A.reviewVerdict(IDLE, form({ verdict: "ban", note: "Confirmed: the ship is a copy of another project." }));
    expect(confirmed.status).toBe("saved");
    expect(statusWritten()).toBe("banned");
    expect(payouts()).toEqual([{ reviewerId: "rev", projectId: "p1", kind: "ban", amountOre: 2, status: "pending" }]);

    calls.length = 0;
    viewer = makeViewer({ access: { isOwner: false, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass", triage: null, claimedBy: "rev" } });
    const refused = await A.reviewVerdict(IDLE, form({ verdict: "ban", note: "Not an owner, so this must not confirm." }));
    expect(refused.status).toBe("error");
    expect(payouts()).toEqual([]);
  });
});

describe("send back to the first pass", () => {
  const finalViewer = () => makeViewer({ id: "fin", access: { isOwner: false, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });

  it("returns a second-pass ship to the queue, clears the first pass and releases pending Ore", async () => {
    viewer = finalViewer();
    ship = makeShip({ status: "second-pass", firstPassBy: "rev", firstPassMinutes: 600, claimedBy: null, facts: { status: "second-pass", claimedBy: null } });
    const result = await A.sendBackShip(IDLE, form({ reason: REASON }));
    expect(result).toMatchObject({ status: "saved", message: expect.stringContaining("first-pass queue") });
    const write = call("project.updateMany")?.args[0] as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(write.where).toMatchObject({ id: "p1", status: "second-pass", heldAt: null, proposedBanBy: null });
    expect(write.data).toMatchObject({ status: "submitted", firstPassBy: null, firstPassMinutes: null, claimedBy: null });
    expect(indexOf("$queryRaw")).toBeLessThan(indexOf("project.updateMany"));
    expect(callsOf("ledgerEntry.aggregate").some((entry) => (entry.args[0] as { where: { status: string } }).where.status === "pending")).toBe(true);
    expect(auditActions()).toEqual(["review.sendback"]);
    const after = (call("auditEvent.create")?.args[0] as { data: { after: { verdict: string } } }).data.after;
    expect(after.verdict).toBe("sent_back");
  });

  it("refuses a plain reviewer, a ban proposal and a missing reason, and writes nothing", async () => {
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass", claimedBy: null } });
    expect((await A.sendBackShip(IDLE, form({ reason: REASON }))).status).toBe("error");
    viewer = finalViewer();
    expect((await A.sendBackShip(IDLE, form({ reason: "" }))).status).toBe("error");
    ship = makeShip({ status: "second-pass", proposedBanBy: "rev", facts: { status: "second-pass", claimedBy: null, proposedBanBy: "rev" } });
    expect(await A.sendBackShip(IDLE, form({ reason: REASON }))).toMatchObject({ status: "error", message: expect.stringContaining("ban proposal") });
    expect(callsOf("project.updateMany")).toHaveLength(0);
    expect(callsOf("auditEvent.create")).toHaveLength(0);
  });

  it("a ship that left the second pass meanwhile is not sent back", async () => {
    viewer = finalViewer();
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass", claimedBy: null } });
    projectUpdateCount = 0;
    try {
      expect((await A.sendBackShip(IDLE, form({ reason: REASON }))).status).toBe("error");
    } finally {
      projectUpdateCount = 1;
    }
    expect(callsOf("auditEvent.create")).toHaveLength(0);
  });
});

describe("re-run the evidence", () => {
  it("reads Hackatime for the builder and each collaborator, runs both checks and records it", async () => {
    ship = makeShip({ facts: { collaboratorIds: ["mate"] } });
    const result = await A.rerunEvidence(IDLE, form({}));
    expect(result).toMatchObject({ status: "saved", message: "Saved. The evidence was read again." });
    expect(callsOf("syncPerson").map((entry) => entry.args[0])).toEqual(["builder", "mate"]);
    expect(callsOf("runDoubleDipCheck").map((entry) => entry.args[0])).toEqual(["p1"]);
    expect(callsOf("precheckOne").map((entry) => entry.args[0])).toEqual(["p1"]);
    expect(auditActions()).toEqual(["review.rerun"]);
    expect(callsOf("project.updateMany")).toHaveLength(0);
  });

  it("names the part that could not run", async () => {
    failRerun = "precheckOne";
    expect(await A.rerunEvidence(IDLE, form({}))).toMatchObject({ status: "saved", message: expect.stringContaining("the pre-check could not run") });
  });

  it("waits ten minutes between runs, and refuses the builder and a closed ship", async () => {
    recentRerun = { createdAt: new Date() };
    expect(await A.rerunEvidence(IDLE, form({}))).toMatchObject({ status: "error", message: expect.stringContaining("10 minutes") });
    recentRerun = null;
    viewer = makeViewer({ id: "builder" });
    expect((await A.rerunEvidence(IDLE, form({}))).status).toBe("error");
    viewer = makeViewer();
    ship = makeShip({ status: "approved", facts: { status: "approved" } });
    expect((await A.rerunEvidence(IDLE, form({}))).status).toBe("error");
    expect(callsOf("syncPerson")).toHaveLength(0);
  });
});

describe("dismiss an evidence flag", () => {
  it("keeps the dismissal and its reason for a flag the ship shows", async () => {
    const result = await A.dismissEvidenceFlag(IDLE, form({ key: "marathon-day:builder:2026-12-02", reason: REASON }));
    expect(result.status).toBe("saved");
    expect((call("evidenceFlagDismissal.create")?.args[0] as { data: Record<string, unknown> }).data).toMatchObject({ projectId: "p1", key: "marathon-day:builder:2026-12-02", dismissedById: "rev" });
    expect(auditActions()).toEqual(["review.flag_dismiss"]);
  });

  it("refuses a key the ship does not show, a missing reason and the builder", async () => {
    expect((await A.dismissEvidenceFlag(IDLE, form({ key: "marathon-day:someone:2026-01-01", reason: REASON }))).status).toBe("error");
    expect((await A.dismissEvidenceFlag(IDLE, form({ key: "marathon-day:builder:2026-12-02", reason: "" }))).status).toBe("error");
    viewer = makeViewer({ id: "builder" });
    expect((await A.dismissEvidenceFlag(IDLE, form({ key: "marathon-day:builder:2026-12-02", reason: REASON }))).status).toBe("error");
    expect(callsOf("evidenceFlagDismissal.create")).toHaveLength(0);
  });
});

describe("per-person deflation on a team ship", () => {
  const teamShip = () => {
    const journals = [
      { id: "j1", seq: 1, title: "", body: "Work", hours: 10, minutes: 600, status: "logged", reviewAction: null, keptMinutes: null, reviewReason: null, authorId: "builder", createdAt: ago(60_000) },
      { id: "j2", seq: 2, title: "", body: "Work", hours: 5, minutes: 300, status: "logged", reviewAction: null, keptMinutes: null, reviewReason: null, authorId: "mate", createdAt: ago(60_000) },
    ];
    return makeShip({ status: "second-pass", journals, claimedMinutes: 900, facts: { status: "second-pass", collaboratorIds: ["mate"] } });
  };

  it("cuts one teammate's hours as a decision on their entries and credits the rest in full", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = teamShip();
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:mate": "2" }));
    expect(result.status).toBe("saved");
    const cut = callsOf("journalEntry.updateMany").map((entry) => entry.args[0] as { where: { id: string }; data: { keptMinutes?: number; reviewAction?: string } }).find((args) => args.where.id === "j2");
    expect(cut?.data).toMatchObject({ reviewAction: "partial", keptMinutes: 120 });
    expect(callsOf("journalEntry.updateMany").some((entry) => (entry.args[0] as { where: { id?: string } }).where.id === "j1")).toBe(false);
    const verdict = callsOf("auditEvent.create").map((entry) => (entry.args[0] as { data: { action: string; after: Record<string, unknown> } }).data).find((data) => data.action === "review.verdict");
    expect(verdict?.after).toMatchObject({ approvedMinutes: 720, personMinutes: { builder: 600, mate: 120 } });
  });

  it("ignores a box for someone with no entries this cycle, and refuses a negative number", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = teamShip();
    expect((await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:mate": "-1" }))).status).toBe("error");
    ship = teamShip();
    const result = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:stranger": "0" }));
    expect(result.status).toBe("saved");
    expect(callsOf("journalEntry.updateMany").filter((entry) => (entry.args[0] as { where: { id?: string } }).where.id !== undefined)).toHaveLength(0);
  });

  it("keeps the reason of a cut made by hand, so a person's box can't make it undoable", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = teamShip();
    Object.assign((ship.journals as object[])[1], { reviewAction: "partial", keptMinutes: 240, reviewReason: "Setup time only." });
    expect((await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:mate": "2" }))).status).toBe("saved");
    const cut = callsOf("journalEntry.updateMany").map((entry) => entry.args[0] as { where: { id?: string }; data: { keptMinutes?: number; reviewReason?: string } }).find((args) => args.where.id === "j2");
    expect(cut?.data).toMatchObject({ keptMinutes: 120, reviewReason: "Setup time only." });
  });

  it("applies the person boxes when an approval overturns a ban proposal", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = teamShip();
    Object.assign(ship, { proposedBanBy: "other", facts: { ...(ship.facts as object), proposedBanBy: "other", claimedBy: "rev" } });
    expect((await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:mate": "2" }))).status).toBe("saved");
    const written = callsOf("project.updateMany").map((entry) => entry.args[0] as { data: { firstPassMinutes?: number } }).find((args) => args.data.firstPassMinutes !== undefined);
    expect(written?.data.firstPassMinutes).toBe(720);
  });

  it("lets a later pass give back what a person's box took off, and keeps their AI hours", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = teamShip();
    Object.assign((ship.journals as object[])[1], { reviewAction: "partial", keptMinutes: 120, reviewReason: "Lowered for this person at the verdict." });
    expect((await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personHours:mate": "5", "personAi:mate": "0" }))).status).toBe("saved");
    const back = callsOf("journalEntry.updateMany").map((entry) => entry.args[0] as { where: { id?: string }; data: { keptMinutes?: number; reviewAction?: string } }).find((args) => args.where.id === "j2");
    expect(back?.data).toMatchObject({ reviewAction: "approve-all", keptMinutes: 300 });
    const verdict = callsOf("auditEvent.create").map((entry) => (entry.args[0] as { data: { action: string; after: Record<string, unknown> } }).data).find((data) => data.action === "review.verdict");
    expect(verdict?.after).toMatchObject({ approvedMinutes: 900, aiMinutes: 0, personAiMinutes: { mate: 0 } });
    ship = teamShip();
    expect((await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), "personAi:mate": "6" }))).status).toBe("error");
  });
});

describe("a lowered total is shared between the entries once", () => {
  const owner = () => makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
  const entry = (seq: number, authorId: string, minutes: number, over: Record<string, unknown> = {}) => ({
    id: `j${seq}`, seq, title: "", body: "Work", hours: minutes / 60, minutes, status: "logged", reviewAction: null, keptMinutes: null, reviewReason: null, authorId, createdAt: ago(60_000), ...over,
  });
  const teamShip = (journals: ReturnType<typeof entry>[], over: Record<string, unknown> = {}) =>
    makeShip({ status: "second-pass", journals, facts: { status: "second-pass", collaboratorIds: ["mate"] }, ...over });
  const approve = (fields: Record<string, string>) => A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), ...fields }));
  // What each entry was written: the decision on it (keptMinutes) or its share of the lowered total (totalCutMinutes), never both.
  const written = () => Object.fromEntries(
    callsOf("journalEntry.updateMany")
      .map((item) => item.args[0] as { where: { id?: string }; data: { keptMinutes?: number; totalCutMinutes?: { increment: number } } })
      .filter((args) => args.where.id)
      .map((args) => [args.where.id, args.data]),
  );

  it("records a lowered total as each entry's share and leaves its decision alone", async () => {
    viewer = owner();
    ship = teamShip([entry(1, "builder", 300), entry(2, "mate", 300)]);
    expect((await approve({ approvedHours: "5" })).status).toBe("saved");
    expect(written()).toEqual({ j1: { totalCutMinutes: { increment: 150 } }, j2: { totalCutMinutes: { increment: 150 } } });
  });

  it("leaves the entries alone when the first pass lowers the total", async () => {
    viewer = makeViewer();
    ship = makeShip();
    expect((await approve({ approvedHours: "5" })).status).toBe("saved");
    expect(written()).toEqual({});
  });

  it("counts an update ship's earlier hours as they were credited, so a new cut applies", async () => {
    viewer = owner();
    ship = teamShip([entry(1, "builder", 600, { status: "approved", reviewAction: "partial", keptMinutes: 300 }), entry(2, "builder", 600)], { approvedMinutes: 300 });
    expect(await approve({ approvedHours: "11" })).toMatchObject({ status: "saved" });
    expect(written()).toEqual({ j2: { totalCutMinutes: { increment: 240 } } });
  });

  it("does not treat a person's prefilled hours, rounded to a tenth, as a cut", async () => {
    viewer = owner();
    ship = teamShip([entry(1, "builder", 140), entry(2, "mate", 300)]);
    expect((await approve({ "personHours:builder": "2.3", "personHours:mate": "5", auditNote: fullAuditNote({ "DEFLATION REASON": "" }) })).status).toBe("saved");
    expect(written()).toEqual({});
  });
});

describe("moving a parked ship on without its fraud score", () => {
  const parked = () => makeShip({ status: "fraud-review", facts: { status: "fraud-review", claimedBy: null, claimedAt: null, claimHeartbeatAt: null } });
  const reason = "The fraud service is not configured, so no score is coming.";

  it("lets an owner move it to the second pass and keeps the reason in the notes", async () => {
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = parked();
    expect((await A.skipFraudScore(IDLE, form({ reason }))).status).toBe("saved");
    expect((call("project.updateMany")?.args[0] as { data: { status: string } }).data.status).toBe("second-pass");
    expect(auditActions()).toEqual(["review.fraud_skip", "review.note"]);
  });

  it("refuses anyone who is not an owner", async () => {
    viewer = makeViewer({ access: { isOwner: false, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = parked();
    expect((await A.skipFraudScore(IDLE, form({ reason }))).status).toBe("error");
    expect(call("project.updateMany")).toBeUndefined();
  });
});

describe("review questions on a verdict", () => {
  const ran = { id: "ran", label: "Ran it locally", help: "", kind: "checkbox" as const, options: [], required: true, tracks: [], position: 0, archived: false };
  const wiring = { id: "wire", label: "Wiring checked", help: "", kind: "checkbox" as const, options: [], required: true, tracks: ["Hardware"], position: 1, archived: false };
  afterAll(() => { reviewFields = []; });

  it("needs a required question to approve, keeps the answers with their labels, and skips another track's", async () => {
    reviewFields = [ran, wiring];
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const refused = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote() }));
    expect(refused).toMatchObject({ status: "error", field: "field_ran" });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const saved = await A.reviewVerdict(IDLE, form({ verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote: fullAuditNote(), field_ran: "1" }));
    expect(saved.status).toBe("saved");
    const verdict = callsOf("auditEvent.create").map((entry) => (entry.args[0] as { data: { action: string; after: Record<string, unknown> } }).data).find((data) => data.action === "review.verdict");
    expect(verdict?.after.fieldAnswers).toEqual([{ id: "ran", label: "Ran it locally", kind: "checkbox", value: "yes" }]);
  });

  it("asks nothing of a verdict that sends the ship back", async () => {
    reviewFields = [ran];
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const result = await A.reviewVerdict(IDLE, form({ verdict: "needs_changes", note: "Please add a README that says how to run it.", reasonCode: "readme" }));
    expect(result.status).toBe("saved");
  });
});

describe("what a verdict tells the builder", () => {
  const verdict = (extra: Record<string, string>) => A.reviewVerdict(IDLE, form({ verdict: "needs_changes", note: "Add a readme.", ...extra }));
  const sent = () => call("notifyVerdict")?.args[0] as { verdict: string; reviewer: string | null; note: string } | undefined;
  const auditAfter = () => (callsOf("auditEvent.create").at(-1)!.args[0] as { data: { after: Record<string, unknown> } }).data.after;

  it("sends needs changes without a name unless the reviewer ticked it, and keeps the resubmit choice on the audit row", async () => {
    expect((await verdict({})).status).toBe("saved");
    expect(sent()).toMatchObject({ verdict: "needs_changes", reviewer: null, note: "Add a readme." });
    expect(auditAfter()).not.toHaveProperty("notifyOnResubmit");

    calls.length = 0;
    expect((await verdict({ revealName: "1", notifyOnResubmit: "1" })).status).toBe("saved");
    expect(sent()?.reviewer).toBe("Rev");
    expect(auditAfter().notifyOnResubmit).toBe(true);
  });

  it("sends nothing when the verdict loses its race", async () => {
    projectUpdateCount = 0;
    expect((await verdict({})).status).toBe("error");
    expect(sent()).toBeUndefined();
    projectUpdateCount = 1;
  });

  it("sends nothing for a first-pass approval, and tells the builder on the final one", async () => {
    const approve = () => A.reviewVerdict(IDLE, form({ verdict: "approved", note: "Nice work.", auditNote: fullAuditNote() }));
    expect((await approve()).status).toBe("saved");
    expect(sent()).toBeUndefined();

    calls.length = 0;
    viewer = makeViewer({ access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } });
    ship = makeShip({ status: "second-pass", facts: { status: "second-pass" } });
    const result = await approve();
    expect(result).toMatchObject({ status: "saved" });
    expect(sent()?.verdict).toBe("approved");
  });
});
