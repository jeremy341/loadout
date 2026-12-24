import { afterAll, beforeEach, describe, expect, test, mock } from "bun:test";

const calls: { name: string; args: unknown }[] = [];
let project: Record<string, unknown> | null;
let rows: Record<string, unknown>[];
let entry: Record<string, unknown> | null;

const realCache = await import("next/cache");
const revalidatePath = mock((path: string) => calls.push({ name: "revalidatePath", args: path }));
mock.module("next/cache", () => ({ revalidatePath }));

const tx = {
  project: {
    findFirst: mock(async (args: unknown) => {
      calls.push({ name: "project.findFirst", args });
      return project;
    }),
  },
  journalEntry: {
    findMany: mock(async (args: unknown) => {
      calls.push({ name: "journalEntry.findMany", args });
      return rows;
    }),
    findFirst: mock(async (args: unknown) => {
      calls.push({ name: "journalEntry.findFirst", args });
      return entry;
    }),
    updateMany: mock(async (args: unknown) => {
      calls.push({ name: "journalEntry.updateMany", args });
      return { count: 1 };
    }),
  },
  // Writes run in a transaction under the project's journal lock: the double runs the transaction on itself and takes the lock as a no-op.
  $transaction: mock(async (run: (client: unknown) => unknown) => run(tx)),
  $executeRaw: mock(async () => 0),
};

const realDb = await import("./db");
const realSession = await import("./session");
// The doubles answer for this file only; once it is done the real modules take over, because later test files may have them linked.
let active = true;
mock.module("./db", () => ({ ...realDb, db: ((...args: Parameters<typeof realDb.db>) => (active ? (tx as never) : realDb.db(...args))) as typeof realDb.db }));
mock.module("./session", () => ({
  ...realSession,
  requireViewer: ((...args: Parameters<typeof realSession.requireViewer>) => (active ? Promise.resolve({ id: "builder" }) : realSession.requireViewer(...args))) as typeof realSession.requireViewer,
}));
afterAll(() => {
  active = false;
  mock.restore();
  mock.module("next/cache", () => realCache);
});

const actions = await import("./journal-actions");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  calls.length = 0;
  project = { id: "p1", status: "draft", track: "Hardware" };
  rows = [{ id: "j1", title: "Board assembly", lapseUrl: null, status: "logged", keptMinutes: null, reviewAction: null }];
  entry = { id: "j1", projectId: "p1", project: { status: "draft" } };
});

describe("listJournalLapseEntries", () => {
  test("returns only the signed-in builder's editable project entries", async () => {
    const result = await actions.listJournalLapseEntries("p1");
    expect(result).toEqual({
      ok: true,
      open: true,
      entries: [{ id: "j1", title: "Board assembly", lapseUrl: null, verified: null, editable: true }],
    });
    const query = calls.find((call) => call.name === "journalEntry.findMany")?.args as { where: Record<string, unknown> };
    expect(query.where).toMatchObject({ projectId: "p1", authorId: "builder", project: { ownerId: "builder", track: "Hardware" } });
  });

  test("does not return entries when the viewer does not own a Hardware project", async () => {
    project = null;
    const result = await actions.listJournalLapseEntries("p1");
    expect(result).toMatchObject({ ok: false });
    expect(calls.some((call) => call.name === "journalEntry.findMany")).toBe(false);
  });
});

describe("setJournalLapseUrl", () => {
  test("rejects unsafe URLs before looking up or writing an entry", async () => {
    const result = await actions.setJournalLapseUrl({ status: "idle" }, form({ projectId: "p1", entryId: "j1", lapseUrl: "javascript:alert(1)" }));
    expect(result).toMatchObject({ status: "error", field: "lapseUrl" });
    expect(calls.some((call) => call.name === "journalEntry.updateMany")).toBe(false);
  });

  test("stores a validated URL on the builder's own entry, even one a reviewer has marked", async () => {
    const result = await actions.setJournalLapseUrl({ status: "idle" }, form({ projectId: "p1", entryId: "j1", lapseUrl: "https://lapse.hackclub.com/timelapse/abc" }));
    expect(result).toMatchObject({ status: "saved", savedUrl: "https://lapse.hackclub.com/timelapse/abc" });
    const write = calls.find((call) => call.name === "journalEntry.updateMany")?.args as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(write.where).toEqual({ id: "j1", projectId: "p1", authorId: "builder" });
    expect(write.data).toEqual({ lapseUrl: "https://lapse.hackclub.com/timelapse/abc" });
  });

  test("removes a saved URL without replacing the journal entry", async () => {
    const result = await actions.setJournalLapseUrl({ status: "idle" }, form({ projectId: "p1", entryId: "j1", remove: "true" }));
    expect(result).toMatchObject({ status: "saved", savedUrl: null });
    const write = calls.find((call) => call.name === "journalEntry.updateMany")?.args as { data: Record<string, unknown> };
    expect(write.data).toEqual({ lapseUrl: null });
  });
});

describe("updateJournalEntry on an approved entry", () => {
  const edit = (hours: string) => form({ entryId: "j1", title: "Board assembly", body: "Soldered the board and checked every joint. ".repeat(10), hours });
  beforeEach(() => {
    entry = { id: "j1", projectId: "p1", hours: 2, status: "approved", project: { status: "needs-changes", track: "Tools" } };
  });

  test("refuses to change the approved hours", async () => {
    const result = await actions.updateJournalEntry({ status: "idle" }, edit("3"));
    expect(result).toMatchObject({ status: "error", field: "hours" });
    expect(calls.some((call) => call.name === "journalEntry.updateMany")).toBe(false);
  });

  test("refuses to delete it, so its hours cannot be logged and paid twice", async () => {
    const result = await actions.deleteJournalEntry({ status: "idle" }, form({ entryId: "j1" }));
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("already approved") });
    expect(calls.some((call) => call.name === "journalEntry.deleteMany")).toBe(false);
  });
});
