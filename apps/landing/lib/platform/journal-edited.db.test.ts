// A builder's edit of a journal entry is dated, and nothing else is (a review decision moves updatedAt, not editedAt). Only the
// session, admission and Next's cache are stood in.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import * as realAdmission from "./eligibility-gate";
import * as realSession from "./session";

let viewer: { id: string };
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realAdmission, admissionRefusal: async () => null }));

const { updateJournalEntry } = await import("./journal-actions");
const { listJournal } = await import("./journal-data");

const RUN = `jedit${Date.now().toString(36)}`;
const BODY = "I wrote the parser and its tests, then fixed the two cases that failed on empty input files. ".repeat(3).trim();
let owner = "";
let projectId = "";

function form(entryId: string, hours: string, body = BODY) {
  const fd = new FormData();
  for (const [key, value] of Object.entries({ entryId, title: "Parser work", body, hours })) fd.set(key, value);
  return fd;
}

describe.skipIf(!process.env.DATABASE_URL)("journal entry edit mark", () => {
  beforeAll(async () => {
    owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN, handle: RUN }, select: { id: true } })).id;
    projectId = (await db().project.create({ data: { ownerId: owner, title: `${RUN} project`, status: "needs-changes", track: "Tools" }, select: { id: true } })).id;
    viewer = { id: owner };
  });
  afterAll(async () => {
    await db().journalEntry.deleteMany({ where: { projectId } });
    await db().project.deleteMany({ where: { id: projectId } });
    await db().person.deleteMany({ where: { id: owner } });
  });

  const entry = (data: Record<string, unknown> = {}) =>
    db().journalEntry.create({ data: { projectId, authorId: owner, title: "Parser work", body: BODY, hours: 2, ...data }, select: { id: true } });

  test("a builder edit sets editedAt, and a write that is not an edit does not", async () => {
    const { id } = await entry();
    await db().journalEntry.update({ where: { id }, data: { status: "approved", reviewAction: "approve-all", keptMinutes: 120 } });
    expect((await db().journalEntry.findUniqueOrThrow({ where: { id } })).editedAt).toBeNull();
    const before = Date.now();
    expect(await updateJournalEntry({ status: "idle" }, form(id, "2", `${BODY} Added a note.`))).toMatchObject({ status: "saved" });
    const listed = (await listJournal(projectId)).find((row) => row.id === id);
    expect(listed?.editedAt?.getTime()).toBeGreaterThanOrEqual(before);
  });

  test("approved hours still cannot change, and the refused edit leaves no mark", async () => {
    const { id } = await entry({ status: "approved" });
    expect((await updateJournalEntry({ status: "idle" }, form(id, "3"))).status).toBe("error");
    const row = await db().journalEntry.findUniqueOrThrow({ where: { id } });
    expect(row.hours).toBe(2);
    expect(row.editedAt).toBeNull();
  });
});
