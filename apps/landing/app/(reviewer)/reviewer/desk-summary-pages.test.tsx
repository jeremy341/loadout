import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realDataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import * as realPlatformDb from "@/lib/platform/db";
import * as realModeration from "@/lib/platform/moderation-data";
import * as realReal from "@/reviewer-dash/lib/real";
import * as realSlackHandle from "@/app/(reviewer)/reviewer/fulfillment/SlackHandle";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";
import { PROJECTS } from "@/reviewer-dash/lib/sample/index";
import { peopleStore } from "@/reviewer-dash/lib/sample/people-data";

const testEnv: Record<string, string | undefined> = process.env;

const real = { guard: { ...realGuard }, note: { ...realDataScopeNote }, db: { ...realPlatformDb }, moderation: { ...realModeration }, real: { ...realReal }, slack: { ...realSlackHandle } };
const access: AdminAccess = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
  isOwner: true, isReviewer: true, isHelper: false, isFulfiller: false,
  canSecondPass: true, canEditSubmission: true, canFraudReview: true, canAiDraft: true,
  canOpenFullQueue: true, reviewQueues: "both",
};

// The database stub: a count or a list per "model.method", and a switch for "no database connected".
let connected = true;
const answers: Record<string, unknown> = {};
const operationQueries: unknown[] = [];
const model = (name: string) =>
  new Proxy({}, { get: (_, method: string) => async (...args: unknown[]) => {
    if (name === "programOperation" && method === "findMany") operationQueries.push(args[0]);
    return answers[`${name}.${method}`] ?? (method === "findMany" ? [] : method === "aggregate" ? { _sum: {} } : method === "findUnique" || method === "findFirst" ? null : 0);
  } });
const client = new Proxy({}, { get: (_, name: string) => model(name) });

mock.module("@/reviewer-dash/lib/guard", () => ({ ...real.guard, requirePage: async () => access }));
mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => ({ ...real.note, default: () => null }));
mock.module("@/lib/platform/db", () => ({ ...real.db, databaseConfigured: () => connected, db: () => client as never }));
mock.module("@/lib/platform/moderation-data", () => ({ ...real.moderation, listViolationRows: async () => [] }));
mock.module("@/reviewer-dash/lib/real", () => ({ ...real.real, loadAudits: async () => ({ audits: [], notes: [] }) }));
mock.module("@/app/(reviewer)/reviewer/fulfillment/SlackHandle", () => ({ SlackHandle: ({ id, fallback }: { id: string; fallback?: string }) => <span>{fallback ?? id}</span> }));

const saved = { node: testEnv.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => (value === undefined ? delete process.env[key] : (process.env[key] = value));
const rosterBefore = new Map(peopleStore.fulfillers);
afterAll(() => {
  mock.module("@/reviewer-dash/lib/guard", () => real.guard);
  mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => real.note);
  mock.module("@/lib/platform/db", () => real.db);
  mock.module("@/lib/platform/moderation-data", () => real.moderation);
  mock.module("@/reviewer-dash/lib/real", () => real.real);
  mock.module("@/app/(reviewer)/reviewer/fulfillment/SlackHandle", () => real.slack);
  mock.restore();
  peopleStore.fulfillers.clear();
  for (const [key, row] of rosterBefore) peopleStore.fulfillers.set(key, row);
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});

beforeEach(() => {
  testEnv.NODE_ENV = "production";
  delete process.env.LOADOUT_REVIEWER_SAMPLES;
  connected = true;
  operationQueries.length = 0;
  for (const key of Object.keys(answers)) delete answers[key];
});

const overview = async () => renderToStaticMarkup(await (await import("./page")).default({ searchParams: Promise.resolve({}) }));
const stats = async () => renderToStaticMarkup(await (await import("./stats/page")).default());
const operations = async (searchParams: Record<string, string> = {}) =>
  renderToStaticMarkup(await (await import("./operations/page")).default({ searchParams: Promise.resolve(searchParams) }));
const fulfiller = async (id: string) => renderToStaticMarkup(await (await import("./fulfillers/[id]/page")).default({ params: Promise.resolve({ id }) }));
const fixtureProject = PROJECTS[0].name;

describe("overview", () => {
  test("production shows database counts and no fixture label or records", async () => {
    answers["person.count"] = 4242;
    answers["project.count"] = 77;
    const html = await overview();
    expect(html).toContain("4,242");
    expect(html).toContain(">77<");
    expect(html).not.toContain("fixture");
    expect(html).not.toContain(fixtureProject);
  });

  test("production with an empty database shows zeros and empty states, not fixture numbers", async () => {
    const html = await overview();
    expect(html).toContain("Nothing yet");
    expect(html).not.toContain(fixtureProject);
  });

  test("production without a database says it is not available", async () => {
    connected = false;
    const html = await overview();
    expect(html).toContain("Not available yet");
    expect(html).not.toContain("Builders");
  });

  test("production with the sample switch keeps the fixture figures, labelled", async () => {
    process.env.LOADOUT_REVIEWER_SAMPLES = "1";
    answers["person.count"] = 4242;
    const html = await overview();
    expect(html).toContain("Sample data");
    expect(html).not.toContain("4,242");
  });

  test("development is unchanged: fixture figures with the label", async () => {
    testEnv.NODE_ENV = "development";
    connected = false;
    const html = await overview();
    expect(html).toContain("Sample data");
    expect(html).toContain("Builders");
  });
});

describe("stats", () => {
  test("production shows database totals and the approved gallery only", async () => {
    answers["person.count"] = 31;
    answers["project.count"] = 6;
    answers["project.aggregate"] = { _sum: { approvedMinutes: 600 } };
    answers["ledgerEntry.aggregate"] = { _sum: { amountOre: 1234 } };
    answers["auditEvent.count"] = 18;
    answers["project.findMany"] = [{ seq: 100001, title: "Etch bot", description: "A plotter", approvedMinutes: 90, owner: { displayName: "Ada" }, firstShippedAt: null }];
    const html = await stats();
    expect(html).toContain(">31<");
    expect(html).toContain(">10<");
    expect(html).toContain("1,234");
    expect(html).toContain(">18<");
    expect(html).toContain("Etch bot");
    expect(html).not.toContain("fixture");
    expect(html).not.toContain(fixtureProject);
  });

  test("production without a database shows no figures or chart", async () => {
    connected = false;
    const html = await stats();
    expect(html).toContain("Not available yet");
    expect(html).not.toContain("Reviews done");
    expect(html).not.toContain("Ships per day");
  });

  test("development keeps the labelled fixture page", async () => {
    testEnv.NODE_ENV = "development";
    const html = await stats();
    expect(html).toContain("Sample data");
    expect(html).toContain("Reviews done");
  });
});

describe("operations schedule", () => {
  test("loads and shows only the requested 25-row page", async () => {
    const operation = {
      id: "op-26",
      slug: "operation-26",
      name: "Operation 26",
      startsAt: new Date("2026-01-01T00:00:00Z"),
      endsAt: new Date("2027-01-01T00:00:00Z"),
      pausedAt: null,
      endedAt: null,
      version: 1,
    };
    answers["programOperation.count"] = 26;
    answers["programOperation.findMany"] = [operation];
    answers["programOperation.findUnique"] = operation;

    const html = await operations({ page: "2", slug: operation.slug });

    expect(operationQueries[0]).toMatchObject({ skip: 25, take: 25 });
    expect(html).toContain("Operation 26");
    expect(html).toContain("Showing 26 to 26 of 26");
  });

  test("an unknown operation address falls back to the one in progress", async () => {
    const base = { pausedAt: null, endedAt: null, version: 1, endsAt: new Date("2027-01-01T00:00:00Z") };
    const listed = { ...base, id: "op-listed", slug: "operation-listed", name: "Operation Listed", startsAt: new Date("2026-06-01T00:00:00Z") };
    const active = { ...base, id: "op-active", slug: "operation-active", name: "Operation Active", startsAt: new Date("2026-01-01T00:00:00Z") };
    answers["programOperation.count"] = 2;
    answers["programOperation.findMany"] = [listed];
    answers["programOperation.findFirst"] = active;

    const html = await operations({ slug: "no-such-operation" });

    expect(html).toContain("Operation Active");
  });
});

describe("fulfiller", () => {
  const person = { id: "p-ful", email: "ful@loadout.test", displayName: "Real Fulfiller", handle: "realful", slackId: null };
  const commitment = {
    id: "c1",
    committedAt: new Date("2026-12-02T00:00:00Z"),
    doneAt: null,
    order: { number: "LO-1042", status: "shipped", trackingNumber: "TRK-REAL-1", person: { id: "buyer1", displayName: "Grace" }, lines: [{ quantity: 1, item: { name: "Sticker pack" } }], events: [{ at: new Date("2026-12-03T00:00:00Z") }] },
  };
  beforeEach(() => {
    peopleStore.fulfillers.clear();
    peopleStore.fulfillers.set("realful", { slack_user_id: "realful", created_at: "2026-11-01T00:00:00.000Z" });
    answers["person.findUnique"] = person;
    answers["roleGrant.findMany"] = [{ role: "fulfiller" }];
  });

  test("production shows the fulfiller's real orders and no fixture note", async () => {
    answers["fulfillmentCommitment.findMany"] = [commitment];
    const html = await fulfiller("realful");
    expect(html).toContain("Sticker pack");
    expect(html).toContain("TRK-REAL-1");
    expect(html).toContain("Grace");
    expect(html).not.toContain("fixture");
  });

  test("production with no commitments says so instead of showing fixture orders", async () => {
    const html = await fulfiller("realful");
    expect(html).toContain("No orders claimed yet");
    expect(html).not.toContain("fixture");
  });

  test("production does not show the page for someone who is not a fulfiller in the database", async () => {
    answers["roleGrant.findMany"] = [];
    await expect(fulfiller("realful")).rejects.toThrow();
  });

  test("production never reads the sample orders for a fixture assignee", async () => {
    const { FULFILMENT_ORDERS } = await import("@/lib/reviewer/fulfilment");
    const assignee = FULFILMENT_ORDERS.find((order) => order.assignee)!.assignee!;
    peopleStore.fulfillers.set(assignee, { slack_user_id: assignee, created_at: "2026-11-01T00:00:00.000Z" });
    answers["person.findUnique"] = { ...person, handle: assignee };
    const html = await fulfiller(assignee);
    expect(html).toContain("No orders claimed yet");
  });

  test("development shows the labelled fixture orders", async () => {
    testEnv.NODE_ENV = "development";
    const { FULFILMENT_ORDERS } = await import("@/lib/reviewer/fulfilment");
    const assignee = FULFILMENT_ORDERS.find((order) => order.assignee)!.assignee!;
    peopleStore.fulfillers.set(assignee, { slack_user_id: assignee, created_at: "2026-11-01T00:00:00.000Z" });
    const html = await fulfiller(assignee);
    expect(html).toContain("Sample data");
  });
});
