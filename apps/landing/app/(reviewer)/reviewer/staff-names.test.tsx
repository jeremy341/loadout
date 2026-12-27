// A signed-up staff account with no handle or Slack ID is identified by its internal id. The desk shows that person's name.
import { afterAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realDataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realDb from "@/reviewer-dash/lib/db";
import * as realSlack from "@/reviewer-dash/lib/slack";
import * as realTeamLog from "@/reviewer-dash/app/_components/TeamLog";
import * as realSelfReview from "@/reviewer-dash/app/_components/SelfReviewCard";

const real = { note: { ...realDataScopeNote }, guard: { ...realGuard }, db: { ...realDb }, slack: { ...realSlack }, log: { ...realTeamLog }, self: { ...realSelfReview } };
const NAMES: Record<string, string> = { cmowner: "Jane Doe", cmhelper: "Sam Field" };

mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => ({ ...realDataScopeNote, default: () => null }));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({ session: { slackId: "cmowner", personId: "cmowner", name: "Jane Doe" }, isOwner: true }),
  ownerSlackIds: async () => ["cmowner"],
  secondPassSlackIds: async () => [],
}));
mock.module("@/reviewer-dash/lib/db", () => ({
  ...realDb,
  listAdmins: async () => [],
  listHelpers: async () => [{ slack_user_id: "cmhelper" }],
  listFulfillers: async () => [],
  pageEvents: async () => ({ page: 1, pages: 1, per: 50, total: 1, skip: 0, rows: [{ id: 1, type: "show_and_tell", name: "Demo night", config: {}, starts_at: "2027-01-01T10:00:00.000Z", ends_at: "2027-01-01T11:00:00.000Z", stopped_at: null, created_by: "cmowner" }] }),
  listFormSubmissions: async () => [{ id: 1, form_key: "review", slack_id: "U1", name: "Applicant", answers: {}, status: "accepted", decided_by: "cmowner", decided_at: "2026-12-20T10:00:00.000Z", interesting_at: null, interesting_by: "", created_at: "2026-12-19T10:00:00.000Z" }],
  listFormConfigs: async () => [{ form_key: "review", title: "Review", description: "", questions: [], close_at: null, updated_by: "cmowner", updated_at: null }],
}));
mock.module("@/reviewer-dash/lib/slack", () => ({
  ...realSlack,
  slackHandles: async (ids: string[]) => new Map(ids.map((id) => [id, NAMES[id] ?? id])),
}));
mock.module("@/reviewer-dash/app/_components/TeamLog", () => ({ ...realTeamLog, TeamLog: () => null }));
mock.module("@/reviewer-dash/app/_components/SelfReviewCard", () => ({ ...realSelfReview, SelfReviewCard: () => null }));

afterAll(() => {
  mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => real.note);
  mock.module("@/reviewer-dash/lib/guard", () => real.guard);
  mock.module("@/reviewer-dash/lib/db", () => real.db);
  mock.module("@/reviewer-dash/lib/slack", () => real.slack);
  mock.module("@/reviewer-dash/app/_components/TeamLog", () => real.log);
  mock.module("@/reviewer-dash/app/_components/SelfReviewCard", () => real.self);
  mock.restore();
});

describe("staff names on the desk", () => {
  test("Team and roles leads with the name and keeps the identifier beside it", async () => {
    const Page = (await import("./admins/page")).default;
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Sam Field");
    expect(html).toContain('value="cmhelper"');
  });

  test("an event names its creator", async () => {
    const Page = (await import("./events/page")).default;
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("by Jane Doe");
    expect(html).not.toContain("cmowner");
  });

  test("form decisions and settings name the owner", async () => {
    const Page = (await import("./forms/page")).default;
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("last edited by Jane Doe");
    expect(html).toMatch(/by (<!-- -->)?Jane Doe/);
    expect(html).not.toContain("cmowner");
  });
});

describe("the one team list", () => {
  const render = async (params: { role?: string }) => renderToStaticMarkup(await (await import("./admins/page")).default({ searchParams: Promise.resolve(params) }));

  test("an owner has no remove, and a helper's remove names the role", async () => {
    const html = await render({});
    expect(html).toContain("Owners are set in the deployment settings");
    expect(html).toContain("Helper role from Sam Field");
    expect(html).not.toContain("Owner role from");
    expect(html).not.toContain('value="cmowner"');
  });

  test("the role filter keeps only that role's people", async () => {
    const html = await render({ role: "helper" });
    expect(html).toContain("Sam Field");
    expect(html).not.toContain("Jane Doe");
  });
});
