// The desk's ticket actions for signed-up staff, whose session id is their Person id.
import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";

const real = { db: { ...realDb } };
const people = [
  { id: "cm-linked", slackId: "U0LINKED1", displayName: "Jane Doe" },
  { id: "cm-unlinked", slackId: null, displayName: "Sam Field" },
];
const fake = {
  person: {
    findUnique: async ({ where }: { where: { id: string } }) => people.find((p) => p.id === where.id) ?? null,
    findMany: async () => people,
  },
  ticket: {
    count: async () => 1,
    findFirst: async () => ({ id: "tk1", messageTs: "1765100000.000100", text: "Help", authorSlackId: "U0BUILDER" }),
  },
  ticketMessage: {
    findMany: async () => [
      { authorKind: "helper", authorSlackId: "U0LINKED1", text: "Looking", slackTs: "1765100001.000100", createdAt: new Date() },
      { authorKind: "helper", authorSlackId: "cm-unlinked", text: "Done", slackTs: "1765100002.000100", createdAt: new Date() },
    ],
  },
};
mock.module("@/lib/platform/db", () => ({ ...realDb, databaseConfigured: () => true, db: () => fake }));

const { ticketActorId } = await import("./ticketActor");
const { ticketThread } = await import("./tickets");

afterAll(() => {
  mock.module("@/lib/platform/db", () => real.db);
  mock.restore();
});

describe("ticket actions by signed-up staff", () => {
  test("a linked account is recorded under its Slack id, as the bot records it", async () => {
    expect(await ticketActorId({ personId: "cm-linked", slackId: "cm-linked" })).toBe("U0LINKED1");
  });

  test("an account with no Slack id keeps its session id", async () => {
    expect(await ticketActorId({ personId: "cm-unlinked", slackId: "cm-unlinked" })).toBe("cm-unlinked");
  });

  test("the thread names staff and leaves an unknown author as is", async () => {
    const thread = await ticketThread("1765100000.000100");
    expect(thread.map((m) => m.name)).toEqual(["U0BUILDER", "Jane Doe", "Sam Field"]);
  });
});
