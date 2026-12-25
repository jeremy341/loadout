// A held ship (Project.heldAt) stays where it is: its builder cannot take it back or delete the project until the hold is released.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realCache = await import("next/cache");
const realNavigation = await import("next/navigation");

const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("next/navigation", () => ({ ...realNavigation, redirect: () => { throw new Error("redirected"); } }));
mock.module("./session", () => ({ ...realSession, requireWritableViewer: async () => viewer, requireSandboxViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));

const { unsubmitShip } = await import("./ship-actions");
const { deleteProject } = await import("./actions");

const RUN = `builder-hold-${Date.now().toString(36)}`;
const idle = { status: "idle" } as const;

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const project = (status: string, held: boolean) =>
  db().project.create({
    data: { ownerId: viewer.id, title: `Held ${status}`, track: "Tools", status, reviewNote: "Check the wiring.", ...(held ? { heldAt: new Date(), holdReason: "checking" } : {}) },
    select: { id: true, title: true },
  });

describe.skipIf(!process.env.DATABASE_URL)("a held project", () => {
  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Held builder" }, select: { id: true } });
    viewer.id = person.id;
  });

  afterAll(async () => {
    if (viewer.id) await db().person.deleteMany({ where: { id: viewer.id } });
    mock.restore();
  });

  test("cannot be taken back", async () => {
    const held = await project("submitted", true);
    const result = await unsubmitShip(idle, form({ projectId: held.id }));
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("on hold") });
    expect(await db().project.findUnique({ where: { id: held.id }, select: { status: true, reviewNote: true } })).toEqual({ status: "submitted", reviewNote: "Check the wiring." });
  });

  test("cannot be taken back when the hold lands while the builder presses the button", async () => {
    const open = await project("submitted", false);
    let pending: ReturnType<typeof unsubmitShip> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.project.update({ where: { id: open.id }, data: { heldAt: new Date() } });
      pending = unsubmitShip(idle, form({ projectId: open.id }));
      await settledOrBlocked(pending, 1, blockerPid);
    });
    expect(await pending).toMatchObject({ status: "error", message: expect.stringContaining("on hold") });
    expect((await db().project.findUnique({ where: { id: open.id }, select: { status: true } }))?.status).toBe("submitted");
  });

  test("cannot be deleted, whatever its status", async () => {
    for (const status of ["draft", "submitted"]) {
      const held = await project(status, true);
      const result = await deleteProject(idle, form({ id: held.id, confirm: held.title }));
      expect(result).toMatchObject({ status: "error", message: expect.stringContaining("on hold") });
      expect(await db().project.count({ where: { id: held.id } })).toBe(1);
    }
  });

  test("can be taken back once the hold is released", async () => {
    const held = await project("submitted", true);
    await db().project.update({ where: { id: held.id }, data: { heldAt: null, holdReason: null } });
    expect((await unsubmitShip(idle, form({ projectId: held.id }))).status).toBe("saved");
  });
});
