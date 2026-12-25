// A block either way hides the row from the API leaderboard, as it does on the site. Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createApiKey } from "@/lib/platform/api-keys-data";
import { db } from "@/lib/platform/db";
import { GET } from "./route";

const RUN = `apiboard${Date.now().toString(36)}`;
const DAY = new Date("2999-01-01T00:00:00.000Z");
const ids: string[] = [];

async function builder(name: string): Promise<string> {
  const person = await db().person.create({ data: { email: `${RUN}${name}@example.test`, displayName: name, handle: `${RUN}${name}`, statsVisible: true } });
  ids.push(person.id);
  return person.id;
}

async function handlesSeenBy(personId: string): Promise<string[]> {
  const key = await createApiKey(personId, "leaderboard test", ["stats"], null);
  if (!key.ok) throw new Error(key.message);
  const response = await GET(new Request("http://localhost/api/v1/leaderboards/hours?window=week", { headers: { authorization: `Bearer ${key.plaintext}` } }));
  expect(response.status).toBe(200);
  const body = (await response.json()) as { items: { rank: number; handle: string }[] };
  expect(body.items.map((item) => item.rank)).toEqual(body.items.map((_, index) => index + 1));
  return body.items.map((item) => item.handle.slice(RUN.length));
}

describe.skipIf(!process.env.DATABASE_URL)("API hours leaderboard", () => {
  let viewer = "";
  let blocked = "";
  let blocker = "";
  let other = "";

  beforeAll(async () => {
    viewer = await builder("viewer");
    blocked = await builder("blocked");
    blocker = await builder("blocker");
    other = await builder("other");
    await db().block.createMany({ data: [{ blockerId: viewer, blockedId: blocked }, { blockerId: blocker, blockedId: viewer }] });
    const rows = [blocked, blocker, other, viewer].map((personId, index) => ({ personId, hours: 10 - index }));
    await db().statSnapshot.create({ data: { kind: "leaderboard-week", day: DAY, data: { rows } } });
  });

  afterAll(async () => {
    await db().statSnapshot.deleteMany({ where: { kind: "leaderboard-week", day: DAY } });
    await db().apiKey.deleteMany({ where: { personId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("leaves out anyone blocked either way with the key owner", async () => {
    expect(await handlesSeenBy(viewer)).toEqual(["other", "viewer"]);
  });

  test("still lists everyone for a builder with no blocks", async () => {
    expect(await handlesSeenBy(other)).toEqual(["blocked", "blocker", "other", "viewer"]);
  });
});
