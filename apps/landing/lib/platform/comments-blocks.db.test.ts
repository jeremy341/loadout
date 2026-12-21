// A block either way keeps two builders out of each other's project comments and kudos: neither can comment on or give kudos to the
// other's project, and neither sees the other's comments.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";

let viewerId = "";
const realSession = await import("./session");
mock.module("next/cache", () => ({ revalidatePath: mock(() => {}) }));
mock.module("./session", () => ({
  ...realSession,
  requireWritableViewer: mock(async () => ({ id: viewerId, email: "viewer@example.test", displayName: "Viewer", roles: [], access: null })),
}));
afterAll(() => mock.restore());

const { addProjectComment, listProjectComments } = await import("./comments-data");
const { toggleKudos } = await import("./kudos-actions");

const RUN = `cblock${Date.now().toString(36)}`;
const personIds: string[] = [];
let ownerId = "";
let projectId = "";

async function builder(suffix: string) {
  const person = await db().person.create({
    data: { email: `${RUN}-${suffix}@example.test`, displayName: `Audit ${suffix}`, handle: `${RUN}${suffix}` },
    select: { id: true },
  });
  personIds.push(person.id);
  return person.id;
}

const kudosForm = () => {
  const form = new FormData();
  form.set("projectId", projectId);
  return form;
};
const idle = { status: "idle", message: "" } as never;

describe.skipIf(!process.env.DATABASE_URL)("blocks on project comments and kudos", () => {
  beforeAll(async () => {
    ownerId = await builder("owner");
    viewerId = await builder("viewer");
    projectId = (await db().project.create({ data: { ownerId, title: `Audit ${RUN}`, track: "Tools", status: "approved" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (projectId) await db().project.deleteMany({ where: { id: projectId } });
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("without a block the viewer comments and gives kudos", async () => {
    expect(await addProjectComment(viewerId, projectId, "A first comment.")).toEqual({ ok: true });
    expect((await toggleKudos(idle, kudosForm())).status).toBe("saved");
    expect(await db().projectKudos.count({ where: { projectId, personId: viewerId } })).toBe(1);
    await db().projectKudos.deleteMany({ where: { projectId, personId: viewerId } });
  });

  test("a block by the owner refuses the comment and the kudos as not found, and hides comments both ways", async () => {
    await addProjectComment(ownerId, projectId, "The owner's reply.");
    await db().block.create({ data: { blockerId: ownerId, blockedId: viewerId } });
    expect(await addProjectComment(viewerId, projectId, "Another comment.")).toEqual({ ok: false, message: "That project was not found." });
    expect(await toggleKudos(idle, kudosForm())).toEqual({ status: "error", message: "That project was not found." });
    expect(await db().projectKudos.count({ where: { projectId, personId: viewerId } })).toBe(0);

    const seenByViewer = await listProjectComments(projectId, viewerId);
    expect(seenByViewer.items.map((item) => item.authorId)).toEqual([viewerId]);
    expect(seenByViewer.total).toBe(1);
    const seenByOwner = await listProjectComments(projectId, ownerId);
    expect(seenByOwner.items.map((item) => item.authorId)).toEqual([ownerId]);
    expect((await listProjectComments(projectId)).total).toBe(2);
  });

  test("a block by the viewer refuses the same way", async () => {
    await db().block.deleteMany({ where: { blockerId: ownerId, blockedId: viewerId } });
    await db().block.create({ data: { blockerId: viewerId, blockedId: ownerId } });
    expect(await addProjectComment(viewerId, projectId, "Another comment.")).toEqual({ ok: false, message: "That project was not found." });
    expect(await toggleKudos(idle, kudosForm())).toEqual({ status: "error", message: "That project was not found." });
  });
});
