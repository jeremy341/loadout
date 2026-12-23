import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realDataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";

const testEnv: Record<string, string | undefined> = process.env;

const real = { ...realGuard };
const access: AdminAccess = {
  session: { slackId: "staff", personId: "staff-id", name: "Staff" },
  isOwner: true,
  isReviewer: true,
  isHelper: false,
  isFulfiller: false,
  isModerator: false,
  isFulfilmentLead: false,
  canSecondPass: true,
  canEditSubmission: true,
  canFraudReview: true,
  canOpenFullQueue: true,
  reviewQueues: "both",
};

mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => ({ ...realDataScopeNote, default: () => null }));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...real,
  requirePage: async () => access,
  requireGuidelinesAck: async () => {},
}));

afterAll(() => {
  mock.module("@/reviewer-dash/lib/guard", () => real);
  mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => realDataScopeNote);
  mock.restore();
  restoreEnv("NODE_ENV", saved.node);
  restoreEnv("LOADOUT_REVIEWER_SAMPLES", saved.samples);
});

const saved = { node: testEnv.NODE_ENV, samples: process.env.LOADOUT_REVIEWER_SAMPLES };
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);
beforeEach(() => {
  testEnv.NODE_ENV = "production";
  delete process.env.LOADOUT_REVIEWER_SAMPLES;
});

const sampleOnlyPages = [
  ["pay", async () => (await import("./review/pay/page")).default({ searchParams: Promise.resolve({}) })],
  ["erasure", async () => (await import("./review/erasure/page")).default()],
  ["ideas", async () => (await import("./ideas/page")).default({ searchParams: Promise.resolve({}) })],
] as const;

describe("sample-only reviewer pages", () => {
  // With a database the Ideas page reads real ideas, so the unavailable state is checked without one.
  const url = process.env.DATABASE_URL;
  beforeEach(() => { delete process.env.DATABASE_URL; });
  afterEach(() => { if (url !== undefined) process.env.DATABASE_URL = url; });

  test("production default shows an unavailable state without fixture records", async () => {
    for (const [name, render] of sampleOnlyPages) {
      const html = renderToStaticMarkup(await render());
      expect(html, name).toContain("Not available yet");
      expect(html, name).not.toContain("sample_builder");
      expect(html, name).not.toContain("kestrel42");
    }
  });

  test("Budget in production reads the database, and with none shows an unavailable state, never the sample", async () => {
    const url = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const html = renderToStaticMarkup(await (await import("./budget/page")).default());
      expect(html).toContain("Not available yet");
      expect(html).not.toContain("Sample figures");
    } finally {
      restoreEnv("DATABASE_URL", url);
    }
  });

  test("Integrity reviews in production reads the database, and with none shows an unavailable state, never the sample", async () => {
    const url = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const html = renderToStaticMarkup(await (await import("./review/(tabs)/fraud-reviews/page")).default({ searchParams: Promise.resolve({}) }));
      expect(html).toContain("Not available yet");
      expect(html).not.toContain("sample_builder");
      expect(html).not.toContain("kestrel42");
    } finally {
      restoreEnv("DATABASE_URL", url);
    }
  });

  test("production does not enable the sample Ideas actions via the preview flag", async () => {
    process.env.LOADOUT_REVIEWER_SAMPLES = "1";
    const renderIdeas = sampleOnlyPages.find(([name]) => name === "ideas")![1];
    const html = renderToStaticMarkup(await renderIdeas());
    expect(html).toContain("Not available yet");
    expect(html).not.toContain("sample_builder");
  });
  test("local pay preview keeps a visible sample label and its sample rows", async () => {
    testEnv.NODE_ENV = "development";
    const html = renderToStaticMarkup(await sampleOnlyPages[0][1]());
    expect(html).toContain("Sample data.");
    expect(html).toContain("bellwether");
  });
});
