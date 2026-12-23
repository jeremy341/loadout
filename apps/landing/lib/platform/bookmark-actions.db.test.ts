import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `bookmark-limit-${Date.now().toString(36)}`;
const PROJECT_IDS = Array.from({ length: 201 }, (_, index) => `${RUN}-${index}`);
const existingIds = PROJECT_IDS.slice(0, 199);
const targetIds = PROJECT_IDS.slice(199);
let personId = "";

const realSession = await import("./session");
mock.module("./session", () => ({
  ...realSession,
  requireWritableViewer: async () => ({ id: personId, email: `${RUN}@example.test`, displayName: "Bookmark tester" }),
  requireSandboxViewer: async () => ({ id: personId, email: `${RUN}@example.test`, displayName: "Bookmark tester" }),
}));
mock.module("./eligibility-gate", () => ({ admissionRefusal: async () => null }));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));

const { toggleBookmark } = await import("./bookmark-actions");
const IDLE = { status: "idle" } as const;

function submission(projectId: string): FormData {
  const formData = new FormData();
  formData.set("projectId", projectId);
  return formData;
}

afterAll(() => mock.restore());

describe.skipIf(!process.env.DATABASE_URL)("the bookmark cap under concurrent adds", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Bookmark tester" }, select: { id: true } });
    personId = person.id;
    await db().project.createMany({
      data: PROJECT_IDS.map((id) => ({ id, ownerId: personId, title: id, track: "Tools", status: "draft" })),
    });
    await db().projectBookmark.createMany({ data: existingIds.map((projectId) => ({ personId, projectId })) });
  });

  afterAll(async () => {
    await db().projectBookmark.deleteMany({ where: { personId } });
    await db().project.deleteMany({ where: { id: { in: PROJECT_IDS } } });
    if (personId) await db().person.deleteMany({ where: { id: personId } });
  });

  test("does not exceed MAX_BOOKMARKS when two new saves race", async () => {
    let first: Promise<unknown> | undefined;
    let second: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
      first = toggleBookmark(IDLE, submission(targetIds[0]!));
      second = toggleBookmark(IDLE, submission(targetIds[1]!));
      await settledOrBlocked(first, 1, blockerPid);
      await settledOrBlocked(second, 2, blockerPid);
    });

    const results = await Promise.all([first, second]);
    expect(results.filter((result) => (result as { status?: string }).status === "saved")).toHaveLength(1);
    expect(await db().projectBookmark.count({ where: { personId } })).toBe(200);
  });
});
