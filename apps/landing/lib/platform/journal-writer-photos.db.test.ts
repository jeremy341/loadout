// Which photos the journal writer shows. An upload that is not saved yet belongs to the writer it was added in, and to no other.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { loadWriter } from "./journal-writer-data";

const RUN = `writer-photos-${Date.now().toString(36)}`;
const ids = { owner: "", project: "", entry: "" };

const photo = (entryId: string | null) =>
  db().journalMedia.create({ data: { projectId: ids.project, entryId, kind: "photo", path: `${RUN}/x.jpg`, width: 8, height: 6, byteSize: 5 }, select: { id: true } });

describe.skipIf(!process.env.DATABASE_URL)("journal writer photos", () => {
  beforeAll(async () => {
    ids.owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Writer photos" }, select: { id: true } })).id;
    ids.project = (await db().project.create({ data: { ownerId: ids.owner, title: "Photos", track: "Tools", status: "draft" }, select: { id: true } })).id;
    ids.entry = (await db().journalEntry.create({ data: { projectId: ids.project, authorId: ids.owner, title: "Old", body: "Old entry", hours: 0 }, select: { id: true } })).id;
    for (let index = 0; index < 6; index += 1) await photo(ids.entry);
  });

  afterAll(async () => {
    if (ids.owner) await db().person.deleteMany({ where: { id: ids.owner } });
  });

  test("an upload from a new entry shows there, not on a saved entry", async () => {
    const pending = await photo(null);
    const editing = await loadWriter(ids.owner, ids.project, ids.entry);
    expect(editing?.photos.map((item) => item.id)).not.toContain(pending.id);
    expect(editing?.photos).toHaveLength(6);
    expect((await loadWriter(ids.owner, ids.project))?.photos.map((item) => item.id)).toEqual([pending.id]);
  });
});
