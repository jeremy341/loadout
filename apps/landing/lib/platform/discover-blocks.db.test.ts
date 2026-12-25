// A block either way takes the other builder's projects out of Explore and search. Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { discoverRails, listBookmarks, searchEquippableTools, searchProjects } from "./discover-data";
import { loadFeedPage } from "./explore-feed-data";

const RUN = `blockfeed${Date.now().toString(36)}`;
const ids: string[] = [];
let viewer = "";
let viewerProject = "";
let otherProject = "";

async function builder(name: string): Promise<{ id: string; project: string }> {
  const person = await db().person.create({ data: { email: `${RUN}${name}@example.test`, displayName: name, handle: `${RUN}${name}` } });
  ids.push(person.id);
  const project = await db().project.create({
    data: { ownerId: person.id, title: `${RUN} ${name}`, track: "Tools", status: "approved", repoUrl: `https://github.com/example/${name}` },
  });
  return { id: person.id, project: project.id };
}

describe.skipIf(!process.env.DATABASE_URL)("Explore and search with blocks", () => {
  beforeAll(async () => {
    ({ id: viewer, project: viewerProject } = await builder("viewer"));
    const blocked = await builder("blocked");
    const blocker = await builder("blocker");
    ({ project: otherProject } = await builder("other"));
    for (const project of [blocked.project, blocker.project, otherProject]) {
      await db().projectBookmark.create({ data: { personId: viewer, projectId: project } });
    }
    await db().block.createMany({ data: [{ blockerId: viewer, blockedId: blocked.id }, { blockerId: blocker.id, blockedId: viewer }] });
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  const sorted = (rows: { id: string }[]) => rows.map((row) => row.id).sort();

  test("search and the feed leave both builders out, and their totals agree", async () => {
    const found = await searchProjects(viewer, { q: RUN, limit: 30 });
    expect(sorted(found.rows)).toEqual([otherProject, viewerProject].sort());
    expect(found.total).toBe(2);
    const feed = await loadFeedPage(viewer, { q: RUN, track: null, saved: false }, 0);
    expect(sorted(feed.cards)).toEqual([otherProject, viewerProject].sort());
  });

  test("the rails and saved projects leave them out", async () => {
    const rails = await discoverRails(viewer);
    expect(rails.newest.filter((row) => row.title.startsWith(RUN)).map((row) => row.id).sort()).toEqual([otherProject, viewerProject].sort());
    expect(sorted(await listBookmarks(viewer))).toEqual([otherProject]);
  });

  test("the Toolbelt search does not offer their tools, even beside the refused ones", async () => {
    const found = await searchEquippableTools(viewer, viewerProject, RUN, { includeBlocked: true, limit: 30 });
    expect(sorted(found.rows)).toEqual([otherProject]);
  });
});
