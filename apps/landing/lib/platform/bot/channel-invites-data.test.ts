import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { PrismaClient } from "../../generated/prisma/client";
import { backfillCandidates, queueChannelInvite, queueReviewInvite, runChannelInviteBackfill, storeSlackId } from "./channel-invites-data";

// The database client is passed to each call, so the real code runs against this in-memory stand-in and no module is replaced.
// The stand-in only has the calls the invite code makes.
type Person = { id: string; slackId: string | null; bannedAt: Date | null; createdAt: number };
type Project = { ownerId: string; status: string; firstShippedAt: Date | null };
type OutboxRow = { id: string; kind: string; slackId: string; text: string; href: string | null; dedupeKey: string; status?: string };

let persons: Person[] = [];
let projects: Project[] = [];
let outbox: OutboxRow[] = [];
let failRead = false;
let failWrite = false;
let failInviteFor: string | null = null;

const person = (id: string, slackId: string | null, extra: Partial<Person> = {}): Person => ({ id, slackId, bannedAt: null, createdAt: 0, ...extra });

const fake = {
  person: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      if (failRead) throw new Error("database detail that must not leak");
      return persons.find((row) => row.id === where.id) ?? null;
    },
    update: async ({ where, data }: { where: { id: string }; data: { slackId: string } }) => {
      if (failWrite) throw new Error("unique clash");
      const row = persons.find((candidate) => candidate.id === where.id);
      if (!row) throw new Error("missing person");
      row.slackId = data.slackId;
      return row;
    },
    findMany: async ({ select }: { select: { projects?: unknown } }) => {
      const rows = persons.filter((row) => row.bannedAt === null && row.slackId !== null).sort((a, b) => a.createdAt - b.createdAt);
      return rows.map((row) => ({
        id: row.id,
        slackId: row.slackId,
        ...(select.projects ? { projects: projects.filter((project) => project.ownerId === row.id) } : {}),
      }));
    },
  },
  project: {
    findMany: async ({ where }: { where: { ownerId: string } }) => projects.filter((project) => project.ownerId === where.ownerId),
    count: async ({ where }: { where: { ownerId: string } }) =>
      projects.filter((project) => project.ownerId === where.ownerId && project.firstShippedAt !== null).length,
  },
  botOutbox: {
    findUnique: async ({ where }: { where: { dedupeKey: string } }) => outbox.find((row) => row.dedupeKey === where.dedupeKey) ?? null,
    updateMany: async ({ where, data }: { where: { dedupeKey: string; status: { in: string[] } }; data: Partial<OutboxRow> }) => {
      const row = outbox.find((item) => item.dedupeKey === where.dedupeKey);
      if (!row?.status || !where.status.in.includes(row.status)) return { count: 0 };
      Object.assign(row, data);
      return { count: 1 };
    },
    createMany: async ({ data }: { data: Omit<OutboxRow, "id"> }) => {
      if (data.slackId === failInviteFor) throw new Error("database down");
      if (outbox.some((row) => row.dedupeKey === data.dedupeKey)) return { count: 0 };
      outbox.push({ id: `o${outbox.length + 1}`, ...data });
      return { count: 1 };
    },
  },
};

const client = fake as unknown as PrismaClient;
const originalSwitch = process.env.LOADOUT_CHANNEL_INVITES;

beforeEach(() => {
  process.env.LOADOUT_CHANNEL_INVITES = "on";
  persons = [];
  projects = [];
  outbox = [];
  failRead = false;
  failWrite = false;
  failInviteFor = null;
});

afterAll(() => {
  if (originalSwitch === undefined) delete process.env.LOADOUT_CHANNEL_INVITES;
  else process.env.LOADOUT_CHANNEL_INVITES = originalSwitch;
});

describe("storeSlackId", () => {
  test("with the switch off, the id is stored and no invite is written", async () => {
    delete process.env.LOADOUT_CHANNEL_INVITES;
    persons = [person("p1", null)];
    await storeSlackId("p1", "U12345678", client);
    expect(persons[0]?.slackId).toBe("U12345678");
    expect(outbox).toEqual([]);
  });

  test("the first id is stored and the main invite is queued once", async () => {
    persons = [person("p1", null)];
    await storeSlackId("p1", "U12345678", client);
    await storeSlackId("p1", "U12345678", client);
    expect(persons[0]?.slackId).toBe("U12345678");
    expect(outbox).toEqual([
      { id: "o1", kind: "channel-invite:main", slackId: "U12345678", text: "invite", href: null, dedupeKey: "channel-invite:main:p1" },
    ]);
  });

  test("a changed id is stored, but the invite is only for an id that went from empty to set", async () => {
    persons = [person("p1", "U11111111")];
    await storeSlackId("p1", "U22222222", client);
    expect(persons[0]?.slackId).toBe("U22222222");
    expect(outbox).toEqual([]);
  });

  test("a write that fails stores nothing and queues nothing", async () => {
    persons = [person("p1", null)];
    failWrite = true;
    await storeSlackId("p1", "U12345678", client);
    expect(persons[0]?.slackId).toBeNull();
    expect(outbox).toEqual([]);
  });

  test("a read that fails still stores the id, and queues no invite it cannot decide", async () => {
    persons = [person("p1", null)];
    failRead = true;
    await storeSlackId("p1", "U12345678", client);
    expect(persons[0]?.slackId).toBe("U12345678");
    expect(outbox).toEqual([]);
  });
});

describe("queueChannelInvite", () => {
  test("a banned person gets no invite", async () => {
    persons = [person("p1", "U12345678", { bannedAt: new Date("2026-12-01T00:00:00.000Z") })];
    await queueChannelInvite("main", "p1", client);
    expect(outbox).toEqual([]);
  });

  test("a person with no person's Slack id gets no invite", async () => {
    persons = [person("p1", null), person("p2", "C12345678")];
    await queueChannelInvite("main", "p1", client);
    await queueChannelInvite("main", "p2", client);
    expect(outbox).toEqual([]);
  });

  test("the review invite is written under its own kind and key", async () => {
    persons = [person("p1", "U12345678")];
    await queueChannelInvite("review", "p1", client);
    expect(outbox).toEqual([
      { id: "o1", kind: "channel-invite:review", slackId: "U12345678", text: "invite", href: null, dedupeKey: "channel-invite:review:p1" },
    ]);
  });

  test("a database failure is logged and never thrown", async () => {
    persons = [person("p1", "U12345678")];
    failRead = true;
    await expect(queueChannelInvite("main", "p1", client)).resolves.toBe("failed");
    expect(outbox).toEqual([]);
  });

  test("a failure is logged by its kind, never by the database message", async () => {
    persons = [person("p1", "U12345678")];
    failRead = true;
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await queueChannelInvite("main", "p1", client);
      expect(warn).toHaveBeenCalledWith("channel_invite.not_queued", "Error");
      expect(JSON.stringify(warn.mock.calls)).not.toContain("must not leak");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("queueReviewInvite", () => {
  test("a person with no shipped project gets no review invite", async () => {
    persons = [person("p1", "U12345678")];
    projects = [{ ownerId: "p1", status: "draft", firstShippedAt: null }];
    await queueReviewInvite("p1", client);
    expect(outbox).toEqual([]);
  });

  test("the first shipped project queues the review invite, once per person", async () => {
    persons = [person("p1", "U12345678")];
    projects = [{ ownerId: "p1", status: "submitted", firstShippedAt: new Date("2026-12-07T09:00:00.000Z") }];
    await queueReviewInvite("p1", client);
    await queueReviewInvite("p1", client);
    expect(outbox.map((row) => row.dedupeKey)).toEqual(["channel-invite:review:p1"]);
  });

  test("with the switch off, nothing is queued", async () => {
    delete process.env.LOADOUT_CHANNEL_INVITES;
    persons = [person("p1", "U12345678")];
    projects = [{ ownerId: "p1", status: "submitted", firstShippedAt: new Date("2026-12-07T09:00:00.000Z") }];
    await queueReviewInvite("p1", client);
    expect(outbox).toEqual([]);
  });
});

describe("backfillCandidates", () => {
  test("main: everyone with a Slack id who is not banned, oldest first", async () => {
    persons = [
      person("a", "U00000001", { createdAt: 2 }),
      person("b", null, { createdAt: 1 }),
      person("c", "U00000003", { createdAt: 3, bannedAt: new Date("2026-12-01T00:00:00.000Z") }),
      person("d", "U00000004", { createdAt: 0 }),
    ];
    expect(await backfillCandidates("main", client)).toEqual([
      { id: "d", slackId: "U00000004" },
      { id: "a", slackId: "U00000001" },
    ]);
  });

  test("review: a submitted project counts before any review, and a dry run predicts that invite", async () => {
    persons = [person("a", "U00000001", { createdAt: 1 }), person("b", "U00000002", { createdAt: 2 })];
    projects = [
      { ownerId: "a", status: "submitted", firstShippedAt: new Date("2026-12-07T09:00:00.000Z") },
      { ownerId: "b", status: "draft", firstShippedAt: null },
    ];
    expect((await backfillCandidates("review", client)).map((row) => row.id)).toEqual(["a"]);
    const dryRun = await runChannelInviteBackfill({ channel: "review", apply: false, list: false }, client);
    expect(dryRun.counts).toEqual({ queued: 0, already: 0, skipped: 0, failed: 0, wouldQueue: 1 });
    expect(outbox).toEqual([]);
  });

  test("review: anyone who has submitted a project, counting legacy spellings, never a draft or a banned person", async () => {
    persons = [
      person("a", "U00000001", { createdAt: 1 }),
      person("b", "U00000002", { createdAt: 2 }),
      person("c", "U00000003", { createdAt: 3 }),
      person("d", "U00000004", { createdAt: 4 }),
      person("e", "U00000005", { createdAt: 5 }),
      person("f", "U00000006", { createdAt: 6, bannedAt: new Date("2026-12-01T00:00:00.000Z") }),
      person("g", "U00000007", { createdAt: 7 }),
      person("h", null, { createdAt: 8 }),
    ];
    projects = [
      { ownerId: "a", status: "approved", firstShippedAt: null },
      { ownerId: "b", status: "Approved ", firstShippedAt: null },
      { ownerId: "c", status: "needs_changes", firstShippedAt: null },
      { ownerId: "d", status: "in-review", firstShippedAt: null },
      { ownerId: "e", status: "draft", firstShippedAt: null },
      { ownerId: "f", status: "approved", firstShippedAt: null },
      { ownerId: "g", status: "second-pass", firstShippedAt: null },
      { ownerId: "h", status: "approved", firstShippedAt: null },
    ];
    expect((await backfillCandidates("review", client)).map((row) => row.id)).toEqual(["a", "b", "c", "d", "g"]);
  });
});

// No client is passed here and DATABASE_URL is unset, so any call that reaches db() throws. With the switch off none may reach it; with the
// switch on, a database that cannot be reached is logged and never thrown.
describe("with no database configured", () => {
  const savedUrl = process.env.DATABASE_URL;
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });
  afterAll(() => {
    if (savedUrl !== undefined) process.env.DATABASE_URL = savedUrl;
  });

  test("with the switch off, the sign-in write and the invites resolve without touching the database", async () => {
    delete process.env.LOADOUT_CHANNEL_INVITES;
    await expect(storeSlackId("p1", "U12345678")).resolves.toBeUndefined();
    await expect(queueChannelInvite("main", "p1")).resolves.toBe("skipped");
    await expect(queueReviewInvite("p1")).resolves.toBeUndefined();
  });

  test("with the switch on, a database that cannot be reached is logged and never thrown", async () => {
    await expect(queueChannelInvite("main", "p1")).resolves.toBe("failed");
    await expect(queueReviewInvite("p1")).resolves.toBeUndefined();
    await expect(storeSlackId("p1", "U12345678")).resolves.toBeUndefined();
  });
});

test("an eligible invite cancelled before delivery can be queued for the new Slack id", async () => {
  persons = [person("p1", "U00000001")];
  await queueChannelInvite("main", "p1", client);
  Object.assign(outbox[0], { status: "cancelled" });
  persons[0].slackId = "U00000002";
  expect(await queueChannelInvite("main", "p1", client)).toBe("queued");
  expect(outbox).toHaveLength(1);
  expect(outbox[0]).toMatchObject({ status: "pending", slackId: "U00000002" });
});

test("explicit backfill retries failed rows and reports the result of each attempt", async () => {
  persons = ["p1", "p2", "p3", "p4", "p5"].map((id, i) => person(id, `U0000000${i + 1}`));
  for (const { id } of persons.slice(0, 3)) await queueChannelInvite("main", id, client);
  Object.assign(outbox[0], { status: "failed", attempts: 4, lastError: "missing_scope" });
  Object.assign(outbox[1], { status: "sent" });
  persons[3].slackId = "C00000004";
  failInviteFor = "U00000005";
  const { runChannelInviteBackfill } = await import("./channel-invites-data");
  expect(await runChannelInviteBackfill({ channel: "main", apply: true, list: false }, client)).toEqual({
    counts: { queued: 1, already: 2, skipped: 1, failed: 1, wouldQueue: 0 },
    listed: [],
  });
  expect(outbox[0]).toMatchObject({ status: "pending", attempts: 0, lastError: null });
});

test("a dry run lists eligible ids only on request and does not write", async () => {
  persons = [person("p1", "U00000001")];
  const { runChannelInviteBackfill } = await import("./channel-invites-data");
  expect(await runChannelInviteBackfill({ channel: "main", apply: false, list: true }, client)).toEqual({
    counts: { queued: 0, already: 0, skipped: 0, failed: 0, wouldQueue: 1 },
    listed: [{ slackId: "U00000001", outcome: "wouldQueue" }],
  });
  expect(outbox).toEqual([]);
});
