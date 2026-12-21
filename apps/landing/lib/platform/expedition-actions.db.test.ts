// Equipping reads what the builder already has equipped and then writes, so a second equip that commits in between must be seen.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked } from "./lock-waits.test-helper";

let viewerId = "";
const realSession = await import("./session");
mock.module("next/cache", () => ({ revalidatePath: mock(() => {}) }));
mock.module("./session", () => ({
  ...realSession,
  requireWritableViewer: mock(async () => ({ id: viewerId, email: "viewer@example.test", displayName: "Viewer", roles: [], access: null })),
}));
afterAll(() => mock.restore());

const { equipExpedition } = await import("./expedition-actions");

const RUN = `equip${Date.now().toString(36)}`;
const projectIds: string[] = [];

const equipForm = (projectId: string) => {
  const form = new FormData();
  form.set("projectId", projectId);
  form.set("expeditionId", "profile-it");
  return form;
};

describe.skipIf(!process.env.DATABASE_URL || process.env.NODE_ENV === "production")("equipping an expedition at the same moment as another equip", () => {
  beforeAll(async () => {
    viewerId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Audit equip", handle: RUN }, select: { id: true } })).id;
    for (const title of ["A", "B"]) {
      projectIds.push((await db().project.create({ data: { ownerId: viewerId, title: `Audit ${title}`, track: "Tools" }, select: { id: true } })).id);
    }
  });

  afterAll(async () => {
    if (viewerId) await db().person.deleteMany({ where: { id: viewerId } });
  });

  test("puts one expedition on one project only", async () => {
    const [first, second] = projectIds;
    let pending: ReturnType<typeof equipExpedition> | undefined;
    await db().$transaction(async (tx) => {
      // The equip below waits on the builder's row while another equip of the same expedition commits on the other project.
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${viewerId} FOR UPDATE`;
      pending = equipExpedition({ status: "idle", message: "" } as never, equipForm(first));
      await settledOrBlocked(pending);
      await tx.projectExpedition.create({ data: { projectId: second, expeditionId: "profile-it" } });
    });
    const result = await pending!;
    expect(result).toMatchObject({ status: "error", field: "elsewhere" });
    expect(await db().projectExpedition.count({ where: { projectId: { in: projectIds }, unequippedAt: null } })).toBe(1);
  });
});
