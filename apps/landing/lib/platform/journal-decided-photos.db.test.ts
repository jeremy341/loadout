// Photos on a journal entry a reviewer decided stay, whether the builder edits the entry or calls the delete route. Adding is
// unchanged. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import * as realAdmission from "./eligibility-gate";
import * as realMediaStore from "./media-store";
import * as realSession from "./session";

let viewer: { id: string };
const removedFiles: string[] = [];
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realAdmission, admissionRefusal: async () => null }));
mock.module("./media-store", () => ({ ...realMediaStore, removeImage: async (path: string) => { removedFiles.push(path); } }));

const { updateJournalEntry } = await import("./journal-actions");
const { deleteJournalMedia, mediaWriteDeps } = await import("./media-data");
const { loadWriter } = await import("./journal-writer-data");

const RUN = `jkeep${Date.now().toString(36)}`;
const BODY = "I wrote the parser and its tests, then fixed the two cases that failed on empty input files. ".repeat(3).trim();
let owner = "";
let projectId = "";

async function entry(data: Record<string, unknown> = {}): Promise<{ id: string; photo: string }> {
  const { id } = await db().journalEntry.create({ data: { projectId, authorId: owner, title: "Parser work", body: BODY, hours: 2, ...data }, select: { id: true } });
  return { id, photo: await photo({ entryId: id }) };
}

async function photo(data: { entryId?: string; draftForEntryId?: string }): Promise<string> {
  return (await db().journalMedia.create({ data: { projectId, kind: "photo", path: `${RUN}/${Math.random()}.jpg`, width: 8, height: 6, byteSize: 5, ...data }, select: { id: true } })).id;
}

function save(entryId: string, photos: string[]) {
  const fd = new FormData();
  for (const [key, value] of Object.entries({ entryId, title: "Parser work", body: BODY, hours: "2", photos: JSON.stringify(photos.map((id) => ({ id, alt: "The parser running" }))) })) fd.set(key, value);
  return updateJournalEntry({ status: "idle" }, fd);
}

const live = async (id: string) => (await db().journalMedia.findUniqueOrThrow({ where: { id } })).deletedAt === null;
const remove = (id: string) => deleteJournalMedia({ id, viewerId: owner }, mediaWriteDeps());
const KEPT = { ok: false as const, status: 409, message: "A reviewer has decided that entry, so its photos stay. You can still add photos." };

describe.skipIf(!process.env.DATABASE_URL)("photos on a decided journal entry", () => {
  beforeAll(async () => {
    owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN, handle: RUN }, select: { id: true } })).id;
    projectId = (await db().project.create({ data: { ownerId: owner, title: `${RUN} project`, status: "needs-changes", track: "Tools" }, select: { id: true } })).id;
    viewer = { id: owner };
  });
  afterAll(async () => {
    await db().journalMedia.deleteMany({ where: { projectId } });
    await db().journalEntry.deleteMany({ where: { projectId } });
    await db().project.deleteMany({ where: { id: projectId } });
    await db().person.deleteMany({ where: { id: owner } });
    mock.restore();
  });

  for (const [label, data] of [["approved", { status: "approved" }], ["cut by a reviewer", { reviewAction: "partial", keptMinutes: 60 }]] as const) {
    test(`an entry ${label} keeps its photos through the delete route and an edit, and takes new ones`, async () => {
      const kept = await entry(data);
      expect(await remove(kept.photo)).toEqual(KEPT);
      expect(await save(kept.id, [])).toMatchObject({ status: "error", message: KEPT.message });
      expect(await live(kept.photo)).toBe(true);
      expect(removedFiles).toEqual([]);

      const added = await photo({ draftForEntryId: kept.id });
      expect(await save(kept.id, [kept.photo, added])).toMatchObject({ status: "saved" });
      expect((await db().journalMedia.findUniqueOrThrow({ where: { id: added } })).entryId).toBe(kept.id);
      expect((await loadWriter(owner, projectId, kept.id))?.keptPhotoIds.sort()).toEqual([kept.photo, added].sort());

      // An upload not saved onto the entry yet is still the builder's to throw away.
      const staged = await photo({ draftForEntryId: kept.id });
      expect((await remove(staged)).ok).toBe(true);
      removedFiles.length = 0;
    });
  }

  test("an entry nobody decided still gives up a photo either way", async () => {
    const first = await entry();
    expect((await remove(first.photo)).ok).toBe(true);
    const second = await entry();
    expect(await save(second.id, [])).toMatchObject({ status: "saved" });
    expect(await live(second.photo)).toBe(false);
    expect((await loadWriter(owner, projectId, second.id))?.keptPhotoIds).toEqual([]);
  });
});
