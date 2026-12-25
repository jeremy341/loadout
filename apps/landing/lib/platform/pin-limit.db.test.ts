// A project staff archived is gone from the builder's lists, so it can't be unpinned and must not use up a pin.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";

const RUN = `pins-${Date.now().toString(36)}`;
let personId = "";

const realSession = await import("./session");
mock.module("./session", () => ({
  ...realSession,
  requireSandboxViewer: async () => ({ id: personId, email: `${RUN}@example.test`, displayName: "Pin tester" }),
}));
mock.module("./eligibility-gate", () => ({ admissionRefusal: async () => null }));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));

const { pinProject } = await import("./profile-actions");

afterAll(() => mock.restore());

describe.skipIf(!process.env.DATABASE_URL)("the pin limit and archived projects", () => {
  beforeAll(async () => {
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Pin tester" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await db().project.deleteMany({ where: { ownerId: personId } });
    if (personId) await db().person.deleteMany({ where: { id: personId } });
  });

  test("a pinned project that was archived does not count towards the limit", async () => {
    const make = (title: string, extra: { pinned?: boolean; archivedAt?: Date }) =>
      db().project.create({ data: { ownerId: personId, title, track: "Tools", status: "approved", ...extra }, select: { id: true } });
    await make("One", { pinned: true });
    await make("Two", { pinned: true });
    await make("Gone", { pinned: true, archivedAt: new Date() });
    const next = await make("Three", {});

    const data = new FormData();
    data.set("id", next.id);
    data.set("pinned", "true");
    expect(await pinProject({ status: "idle" }, data)).toMatchObject({ status: "saved" });
  });
});
