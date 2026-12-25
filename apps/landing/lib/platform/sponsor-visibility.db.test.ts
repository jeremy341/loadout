// What a sponsor guest writes is seen by that guest only (.ulpi/design/sign-in-and-sponsor.md). Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PublicProject } from "@/app/_components/platform/PublicProject";
import { publicBuilder, publicBuilders, publicJournal, publicProject, publicProjects } from "./api-v1/queries-data";
import { db } from "./db";
import { discoverRails, listBookmarks, searchProjects } from "./discover-data";
import { createIdea, listIdeas } from "./ideas-data";
import { getIdea } from "./ideas-view-data";
import { getProfileByHandle } from "./profile-data";
import { createSponsorGuest } from "./sponsor-account";

const RUN = `guestvis${Date.now().toString(36)}`;
const people: string[] = [];
let builder = "";
let guest = "";
let otherGuest = "";
let guestProject = "";
let builderProject = "";
let guestIdea = "";
let builderIdea = "";
const guestHandle = `${RUN}g`;

describe.skipIf(!process.env.DATABASE_URL)("sponsor guest content", () => {
  beforeAll(async () => {
    builder = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Builder", handle: `${RUN}b` } })).id;
    guest = await createSponsorGuest();
    otherGuest = await createSponsorGuest();
    people.push(builder, guest, otherGuest);
    await db().person.update({ where: { id: guest }, data: { handle: guestHandle, bio: "Guest words" } });

    guestProject = (await db().project.create({ data: { ownerId: guest, title: `${RUN} guest project`, track: "Tools" } })).id;
    builderProject = (await db().project.create({ data: { ownerId: builder, title: `${RUN} builder project`, track: "Tools" } })).id;
    await db().journalEntry.create({ data: { projectId: guestProject, authorId: guest, title: "Guest entry", body: "Guest words", hours: 1 } });
    await db().projectBookmark.create({ data: { personId: builder, projectId: guestProject } });

    for (const [author, title] of [[guest, `${RUN} guest idea`], [builder, `${RUN} builder idea`]]) {
      const made = await createIdea(author, { title, body: "A long enough body for an idea post, written for this test." });
      if (!made.ok) throw new Error(made.message);
      if (author === guest) guestIdea = made.id;
      else builderIdea = made.id;
    }
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  const projectsFor = async (viewerId: string) => (await searchProjects(viewerId, { q: RUN, limit: 30 })).rows.map((row) => row.id).sort();
  const ideasFor = async (viewerId: string) => (await listIdeas(viewerId, { query: RUN })).map((row) => row.id).sort();
  const apiProjectsFor = async (viewerId: string) => (await publicProjects(viewerId, { q: RUN, track: null, ownerHandle: null }, null, 30)).map((row) => row.id).sort();

  for (const [who, viewer] of [["a participant", () => builder], ["another guest", () => otherGuest]] as const) {
    test(`is hidden from ${who}`, async () => {
      expect(await projectsFor(viewer())).toEqual([builderProject]);
      expect((await discoverRails(viewer())).newest.map((row) => row.id)).not.toContain(guestProject);
      expect(await PublicProject({ id: guestProject, viewerId: viewer() })).toBeNull();
      expect(await ideasFor(viewer())).toEqual([builderIdea]);
      expect(await getIdea(viewer(), guestIdea)).toBeNull();
      expect(await getProfileByHandle(guestHandle, viewer())).toBeNull();
      expect(await apiProjectsFor(viewer())).toEqual([builderProject]);
      expect(await publicProject(viewer(), guestProject)).toBeNull();
      expect(await publicJournal(viewer(), guestProject, null, 10)).toHaveLength(0);
      expect(await publicBuilder(viewer(), guestHandle)).toBeNull();
      expect((await publicBuilders(viewer(), RUN, null, 10)).map((row) => row.handle)).toEqual([`${RUN}b`]);
    });
  }

  test("is left out of a participant's saved projects", async () => {
    expect(await listBookmarks(builder)).toEqual([]);
  });

  test("is still there for the guest who made it, beside everyone else's", async () => {
    expect(await projectsFor(guest)).toEqual([builderProject, guestProject].sort());
    expect(await PublicProject({ id: guestProject, viewerId: guest })).not.toBeNull();
    expect(await ideasFor(guest)).toEqual([builderIdea, guestIdea].sort());
    expect((await getIdea(guest, guestIdea))?.id).toBe(guestIdea);
    expect((await getProfileByHandle(guestHandle, guest))?.id).toBe(guest);
    expect(await publicProject(guest, guestProject)).not.toBeNull();
  });
});
