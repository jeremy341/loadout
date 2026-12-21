// The builder's project-record writes: a settings save and a ship submit. Invalid record values must be refused before any write,
// and a valid settings save must write the trimmed record in the same update as the project's own fields.
import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";

const writes: string[] = [];
let lastUpdate: Record<string, unknown> | null = null;
// What the row says by the time the write runs; the read above it always sees a draft.
let statusAtWrite = "draft";
let viewer: Record<string, unknown>;

const dbFake = {
  project: {
    findFirst: mock(async () => ({
      id: "p1", status: "draft", description: null, track: "Tools", repoUrl: "https://github.com/example/tool",
      demoUrl: null, isUpdate: false, resubmitCount: 0, approvedMinutes: 0, firstShippedAt: null,
    })),
    updateMany: mock(async (args: { where: { status?: { in?: string[] } }; data: Record<string, unknown> }) => {
      writes.push("project.updateMany");
      if (args.where.status?.in && !args.where.status.in.includes(statusAtWrite)) return { count: 0 };
      lastUpdate = args.data;
      return { count: 1 };
    }),
    update: mock(async (args: { data: Record<string, unknown> }) => {
      writes.push("project.update");
      lastUpdate = args.data;
      return {};
    }),
  },
  $transaction: mock(async (work: (tx: typeof dbFake) => Promise<unknown>) => {
    writes.push("$transaction");
    return work(dbFake);
  }),
};

const realDb = await import("./db");
const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");

mock.module("./db", () => ({ ...realDb, db: () => dbFake as never }));
mock.module("./session", () => ({ ...realSession, requireWritableViewer: async () => viewer, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));

// Bun's module mocks are process-wide: restore them after this file.
afterAll(() => mock.restore());

const { updateProject } = await import("./actions");
const { submitShip } = await import("./ship-actions");
const IDLE = { status: "idle" } as const;

function form(fields: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) fd.append(key, item);
  }
  return fd;
}

const settingsBase = { id: "p1", title: "A project", description: "", track: "Tools" };

beforeEach(() => {
  writes.length = 0;
  lastUpdate = null;
  statusAtWrite = "draft";
  viewer = { id: "builder", access: { isOwner: false, isReviewer: false } };
});

describe("project record settings save", () => {
  it("refuses an over-long Capability Statement before any write", async () => {
    const result = await updateProject(IDLE, form({ ...settingsBase, capabilityStatement: "x".repeat(501), researchModePresent: "1" }));

    expect(result).toMatchObject({ status: "error", field: "capabilityStatement" });
    expect(writes).toEqual([]);
  });

  it("refuses a malformed Research Mode value before any write", async () => {
    const result = await updateProject(IDLE, form({ ...settingsBase, researchModePresent: "1", researchMode: "maybe" }));

    expect(result).toMatchObject({ status: "error", field: "researchMode" });
    expect(writes).toEqual([]);
  });

  it("saves nothing when the project is submitted between the status read and the write", async () => {
    statusAtWrite = "submitted";
    const result = await updateProject(IDLE, form({ ...settingsBase, capabilityStatement: "Late edit.", researchModePresent: "1" }));

    expect(result.status).toBe("error");
    expect(lastUpdate).toBeNull();
  });

  it("writes the trimmed record in the same update as the project fields", async () => {
    const result = await updateProject(IDLE, form({
      ...settingsBase,
      capabilityStatement: "  Compiles traces into a runtime.  ",
      openSourceLicense: "  MIT  ",
      researchModePresent: "1",
      researchMode: "on",
    }));

    expect(result.status).toBe("saved");
    expect(writes).toEqual(["project.updateMany"]);
    expect(lastUpdate).toMatchObject({
      title: "A project",
      capabilityStatement: "Compiles traces into a runtime.",
      openSourceLicense: "MIT",
      researchMode: true,
    });
  });
});

describe("project record ship submit", () => {
  const shipBase = { projectId: "p1", attested: "on" };

  it("refuses an out-of-range AI estimate before any write", async () => {
    const result = await submitShip(IDLE, form({ ...shipBase, aiDeclarationPresent: "1", aiUseCategories: "code-generation", aiEstimatedPercent: "101" }));

    expect(result).toMatchObject({ status: "error", field: "aiEstimatedPercent" });
    expect(writes).toEqual([]);
  });

  it("refuses an unknown AI category before any write", async () => {
    const result = await submitShip(IDLE, form({ ...shipBase, aiDeclarationPresent: "1", aiUseCategories: "magic" }));

    expect(result).toMatchObject({ status: "error", field: "aiUseCategories" });
    expect(writes).toEqual([]);
  });
});
