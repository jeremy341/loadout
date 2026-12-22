import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realCache = await import("next/cache");
const realNavigation = await import("next/navigation");
const realMediaStore = await import("./media-store");
const storedFiles = new Set<string>();
const RUN = `media-delete-race-${Date.now().toString(36)}`;

class RedirectSignal extends Error {
  constructor(readonly location: string) {
    super("redirect");
  }
}

const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("next/navigation", () => ({
  ...realNavigation,
  redirect: (location: string) => { throw new RedirectSignal(location); },
}));
mock.module("./session", () => ({ ...realSession, requireWritableViewer: async () => viewer, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));
mock.module("./media-store", () => ({
  ...realMediaStore,
  removeImage: async (path: string) => { storedFiles.delete(path); },
}));

const { deleteProject } = await import("./actions");
const { storeJournalMedia } = await import("./media-data");
const IMAGE = { bytes: Buffer.from("image"), type: "jpeg" as const, width: 8, height: 6 };
let personId = "";

describe.skipIf(!process.env.DATABASE_URL)("project deletion racing a media upload", () => {
  beforeAll(async () => {
    const person = await db().person.create({
      data: { email: `${RUN}@example.test`, displayName: "Media delete race" },
      select: { id: true },
    });
    personId = person.id;
    viewer.id = person.id;
  });

  afterAll(async () => {
    if (personId) await db().person.deleteMany({ where: { id: personId } });
    mock.restore();
  });

  test("waits for the upload row, then deletes its file with the cascading project delete", async () => {
    const project = await db().project.create({
      data: {
        ownerId: personId,
        title: "Media race project",
        description: "A project used to check the upload and deletion ordering.",
        track: "Tools",
        repoUrl: "https://github.com/example/media-race",
        status: "draft",
      },
      select: { id: true, title: true },
    });

    let storedPath = "";
    let announceUploadReady!: (pid: number) => void;
    const uploadReady = new Promise<number>((resolve) => { announceUploadReady = resolve; });
    let releaseUpload!: () => void;
    const uploadRelease = new Promise<void>((resolve) => { releaseUpload = resolve; });
    const uploadClient = {
      $transaction: (work: (tx: never) => Promise<unknown>) => db().$transaction(async (tx) => {
        const pid = await transactionBackendPid(tx);
        const result = await work(tx as never);
        announceUploadReady(pid);
        await uploadRelease;
        return result;
      }),
    } as unknown as ReturnType<typeof db>;

    const upload = storeJournalMedia(IMAGE, { projectId: project.id, entryId: null, kind: "cover" }, {
      client: uploadClient,
      save: async () => {
        storedPath = `${project.id}/racing.jpg`;
        storedFiles.add(storedPath);
        return storedPath;
      },
      remove: async (path) => { storedFiles.delete(path); },
    });

    const uploadPid = await uploadReady;
    const form = new FormData();
    form.set("id", project.id);
    form.set("confirm", project.title);
    const deletion = deleteProject({ status: "idle" }, form);
    try {
      await settledOrBlocked(deletion, 1, uploadPid);
    } finally {
      releaseUpload();
    }

    await upload;
    const redirect = await deletion.catch((error: unknown) => error);

    expect(redirect).toBeInstanceOf(RedirectSignal);
    expect(storedFiles.has(storedPath)).toBe(false);
    expect(await db().journalMedia.count({ where: { projectId: project.id } })).toBe(0);
    expect(await db().project.count({ where: { id: project.id } })).toBe(0);
  });
});
