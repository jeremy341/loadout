// The queue Previous walks, against a real database, with accounts no seed knows.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { reviewQueueIds } from "./db";

const RUN = `desk-queue-${Date.now().toString(36)}`;
let owner = "";

describe.skipIf(!process.env.DATABASE_URL)("the queue a review page walks", () => {
  const seq: Record<string, number> = {};

  beforeAll(async () => {
    owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Ines Caetano" }, select: { id: true } })).id;
    const ship = async (name: string, data: { status: string; proposedBanBy?: string }, days: number) => {
      const at = new Date(Date.now() - days * 86_400_000);
      seq[name] = (await db().project.create({ data: { ownerId: owner, title: `${RUN} ${name}`, track: "Tools", submittedAt: at, firstShippedAt: at, ...data }, select: { seq: true } })).seq;
    };
    await ship("first", { status: "submitted" }, 9);
    await ship("older", { status: "second-pass" }, 8);
    await ship("ban", { status: "second-pass", proposedBanBy: owner }, 7);
    await ship("newer", { status: "second-pass" }, 6);
  });

  afterAll(async () => {
    await db().person.delete({ where: { id: owner } });
  });

  const walk = async (name: string, over: { canSecondPass?: boolean; isSuper?: boolean; prefer?: "shipped" | "second_review" } = {}) => {
    const ids = await reviewQueueIds({ viewer: "someone-else", canSecondPass: true, isSuper: false, fullQueue: true, prefer: "second_review", currentId: seq[name]!, ...over });
    return Object.keys(seq).filter((key) => ids.includes(seq[key]!)).sort((a, b) => ids.indexOf(seq[a]!) - ids.indexOf(seq[b]!));
  };

  test("a final reviewer on a second-pass ship walks the second-pass queue, oldest wait first", async () => {
    expect(await walk("newer")).toEqual(["older", "newer"]);
    expect(await walk("newer", { isSuper: true })).toEqual(["older", "ban", "newer"]);
  });

  test("a first-pass ship walks the first-pass queue", async () => {
    expect(await walk("first", { prefer: "shipped" })).toEqual(["first"]);
  });
});
