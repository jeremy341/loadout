// A photo added while editing an entry belongs to that entry's editor until Save. Only then is it on the entry.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { loadWriter } from "./journal-writer-data";
import { mediaWriteDeps, photosByEntry, storeJournalMedia } from "./media-data";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realCache = await import("next/cache");

const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));

const { addJournalEntry, updateJournalEntry, deleteJournalEntry } = await import("./journal-actions");

const RUN = `photo-draft-${Date.now().toString(36)}`;
const IMAGE = { bytes: Buffer.from([1, 2, 3]), type: "png" as const, width: 8, height: 6 };
const BODY = "Soldered the second board and checked every joint with the meter before closing the case. ".repeat(3);
const ids = { owner: "", project: "", first: "", second: "" };

const upload = (entryId: string | null) =>
  storeJournalMedia(IMAGE, { projectId: ids.project, entryId, kind: "photo" }, mediaWriteDeps({ save: async () => `${RUN}/x.png`, remove: async () => {} }));
const newEntry = async (title: string) =>
  (await db().journalEntry.create({ data: { projectId: ids.project, authorId: ids.owner, title, body: BODY, hours: 0 }, select: { id: true } })).id;
const attached = async (entryId: string) => ((await photosByEntry([entryId]))[entryId] ?? []).map((photo) => photo.id);
const shown = async (entryId?: string) => ((await loadWriter(ids.owner, ids.project, entryId))?.photos ?? []).map((photo) => photo.id);
const form = (fields: Record<string, string>, photos: string[]) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ title: "Board", body: BODY, hours: "0", ...fields })) data.set(name, value);
  data.set("photos", JSON.stringify(photos.map((id) => ({ id, alt: "The board" }))));
  return data;
};

describe.skipIf(!process.env.DATABASE_URL)("a photo added while editing an entry", () => {
  beforeAll(async () => {
    ids.owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Photo draft" }, select: { id: true } })).id;
    viewer.id = ids.owner;
    ids.project = (await db().project.create({ data: { ownerId: ids.owner, title: "Photos", track: "Tools", status: "draft" }, select: { id: true } })).id;
    ids.first = await newEntry("First");
    ids.second = await newEntry("Second");
  });

  afterAll(async () => {
    if (ids.owner) await db().person.deleteMany({ where: { id: ids.owner } });
    mock.restore();
  });

  test("goes live only when that entry is saved", async () => {
    const photo = await upload(ids.first);
    expect(await attached(ids.first)).toEqual([]);
    expect(await shown(ids.first)).toEqual([photo.id]);
    expect(await shown(ids.second)).toEqual([]);
    expect(await shown()).toEqual([]);

    // Saving something else leaves it alone, even when the form names it.
    expect((await addJournalEntry({ status: "idle" }, form({ projectId: ids.project }, [photo.id]))).status).toBe("saved");
    expect((await updateJournalEntry({ status: "idle" }, form({ entryId: ids.second }, [photo.id]))).status).toBe("saved");
    expect(await attached(ids.second)).toEqual([]);
    expect(await shown(ids.first)).toEqual([photo.id]);

    expect((await updateJournalEntry({ status: "idle" }, form({ entryId: ids.first }, [photo.id]))).status).toBe("saved");
    expect(await attached(ids.first)).toEqual([photo.id]);
  });

  test("counts towards that entry's six", async () => {
    const entry = await newEntry("Full");
    for (let index = 0; index < 6; index += 1) await upload(entry);
    const refused = await upload(entry).then(() => "stored", (error: Error) => error.message);
    expect(refused).toBe("One entry holds up to 6 photos.");
  });

  test("goes with the entry when the entry is deleted", async () => {
    const entry = await newEntry("Short lived");
    const photo = await upload(entry);
    const data = new FormData();
    data.set("entryId", entry);
    expect((await deleteJournalEntry({ status: "idle" }, data)).status).toBe("saved");
    expect(await db().journalMedia.findUnique({ where: { id: photo.id } })).toBeNull();
  });
});
