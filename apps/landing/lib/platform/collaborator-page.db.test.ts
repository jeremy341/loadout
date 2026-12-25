// The invite notification opens the project's own address. A collaborator gets a page there, and can leave from it.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { db } from "./db";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realCache = await import("next/cache");
const realNavigation = await import("next/navigation");

const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("next/navigation", () => ({
  ...realNavigation,
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  notFound: () => { throw new Error("not-found"); },
  redirect: (location: string) => { throw new Error(`redirect:${location}`); },
}));
mock.module("./session", () => ({ ...realSession, requireViewer: async () => viewer, requireWritableViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));

const { default: ProjectPage } = await import("../../app/(platform)/dashboard/(shell)/projects/[id]/page");

const RUN = `collab-page-${Date.now().toString(36)}`;
const ids = { owner: "", guest: "", stranger: "", project: "" };

const open = async (personId: string) => {
  viewer.id = personId;
  const element = await ProjectPage({ params: Promise.resolve({ id: ids.project }), searchParams: Promise.resolve({}) });
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
};

// The message of what a call threw. Not expect().rejects, which hangs here on the calls that go to the database.
const thrown = (promise: Promise<unknown>) => promise.then(() => "nothing thrown", (error: Error) => error.message);

const row = () => db().projectCollaborator.findUnique({ where: { projectId_personId: { projectId: ids.project, personId: ids.guest } } });

describe.skipIf(!process.env.DATABASE_URL)("a collaborator on the project's address", () => {
  beforeAll(async () => {
    const person = (name: string) => db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name, handle: `${name}-${RUN}`.slice(-30) }, select: { id: true } });
    ids.owner = (await person("owner")).id;
    ids.guest = (await person("guest")).id;
    ids.stranger = (await person("other")).id;
    ids.project = (await db().project.create({ data: { ownerId: ids.owner, title: "Shared rover", track: "Tools", status: "draft" }, select: { id: true } })).id;
    await db().projectCollaborator.create({ data: { projectId: ids.project, personId: ids.guest, invitedById: ids.owner, status: "invited" } });
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: ids.project } });
    await db().person.deleteMany({ where: { id: { in: [ids.owner, ids.guest, ids.stranger].filter(Boolean) } } });
    mock.restore();
  });

  test("an invited builder can accept or decline there", async () => {
    const markup = await open(ids.guest);
    expect(markup).toContain("Shared rover");
    expect(markup).toContain("Accept");
    expect(markup).toContain("Decline");
    expect(markup).not.toContain("Leave project");
  });

  test("anyone else still gets a 404", async () => {
    expect(await thrown(open(ids.stranger))).toBe("not-found");
  });

  test("an accepted collaborator can leave, and the projects list links to the page", async () => {
    await db().projectCollaborator.update({ where: { projectId_personId: { projectId: ids.project, personId: ids.guest } }, data: { status: "accepted" } });
    expect(await open(ids.guest)).toContain("Leave project");
    const { listCollaborationsFor } = await import("./collaborators-data");
    expect((await listCollaborationsFor(ids.guest)).map((item) => item.projectId)).toEqual([ids.project]);

    const { leaveAction } = await import("../../app/(platform)/dashboard/(shell)/projects/[id]/collaborator-actions");
    const data = new FormData();
    data.set("projectId", ids.project);
    viewer.id = ids.guest;
    expect(await thrown(leaveAction({ status: "idle" }, data))).toBe("redirect:/dashboard/projects");
    expect(await row()).toBeNull();
    expect(await thrown(open(ids.guest))).toBe("not-found");
  });
});
