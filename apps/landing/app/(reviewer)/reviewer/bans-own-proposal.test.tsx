// A real owner who proposed a ban is offered Withdraw, not Confirm. A real account's session id is its Person id, and the row names
// its proposer the same way, so a namesake is still a different person.
import { afterAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realDataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realDb from "@/reviewer-dash/lib/db";
import * as realModeration from "@/reviewer-dash/lib/sample/moderation";
import * as realSlack from "@/reviewer-dash/lib/slack";
import { toProposalRow } from "@/lib/platform/moderation-data";

const real = { note: { ...realDataScopeNote }, guard: { ...realGuard }, db: { ...realDb }, moderation: { ...realModeration }, slack: { ...realSlack } };
let me = "cm-owner-one";

const proposal = toProposalRow(
  { id: "prop-1", personId: "cm-builder", proposedById: "cm-owner-one", reason: "Hours not supported.", status: "open", decidedById: null, decidedAt: null, createdAt: new Date() },
  undefined,
  new Map([["cm-owner-one", "Jane Doe"], ["cm-builder", "Sam Field"]]),
);

let rows = [proposal];

mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => ({ ...realDataScopeNote, default: () => null }));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({ session: { slackId: me, personId: me, name: "Jane Doe" }, isOwner: true }),
  can: () => true,
}));
mock.module("@/reviewer-dash/lib/db", () => ({ ...realDb, listBanProposals: async () => rows }));
mock.module("@/reviewer-dash/lib/slack", () => ({ ...realSlack, slackHandles: async (ids: string[]) => new Map(ids.map((id) => [id, id === "cm-owner-one" ? "Jane Doe" : id])) }));
mock.module("@/reviewer-dash/lib/sample/moderation", () => ({ ...realModeration, moderationSamplesOn: async () => false }));

afterAll(() => {
  mock.module("@/reviewer-dash/app/_ui/DataScopeNote", () => real.note);
  mock.module("@/reviewer-dash/lib/guard", () => real.guard);
  mock.module("@/reviewer-dash/lib/db", () => real.db);
  mock.module("@/reviewer-dash/lib/sample/moderation", () => real.moderation);
  mock.module("@/reviewer-dash/lib/slack", () => real.slack);
  mock.restore();
});

const render = async () => renderToStaticMarkup(await (await import("./bans/page")).default({ searchParams: Promise.resolve({ tab: "proposed" }) }));

describe("a proposed ban and its proposer", () => {
  test("the proposer may only withdraw it", async () => {
    me = "cm-owner-one";
    const html = await render();
    expect(html).toContain("You proposed this");
    expect(html).toContain("Withdraw");
    expect(html).not.toContain("Confirm ban");
  });

  test("another owner with the same name may confirm it", async () => {
    me = "cm-owner-two";
    const html = await render();
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Confirm ban");
    expect(html).not.toContain("You proposed this");
  });
  test("a proposal saved under an id names the proposer", async () => {
    me = "cm-owner-two";
    rows = [{ ...proposal, proposed_by: "cm-owner-one", proposed_by_id: undefined }];
    const html = await render();
    expect(html).toContain("Jane Doe");
    expect(html).not.toContain("cm-owner-one");
    rows = [proposal];
  });
});
