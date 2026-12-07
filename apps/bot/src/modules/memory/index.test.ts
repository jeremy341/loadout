import { describe, expect, test } from "bun:test";
import { SiteError, type MemoryFact } from "../../types";
import { ADMIN_ID, MEMBER_ID, fakeApp, fakeCtx, type FakeSite } from "../_testkit";
import { createMemoryModule } from "./index";
import * as replies from "./replies";

const DM = "D0000000DM01";
const NOW = new Date("2026-12-07T10:00:00.000Z");
const MENTION_OF_MEMBER = `<@${MEMBER_ID}>`;

let counter = 0;
const ts = (): string => `1700000000.${String((counter += 1)).padStart(6, "0")}`;
const dm = (text: string, user: string = MEMBER_ID) => ({ channel: DM, channel_type: "im", user, text, ts: ts() });
type DmResult = { ok: true } | { ok: false; code: string; final: boolean };
type SetupOptions = { viewing?: boolean; site?: Partial<FakeSite>; dmResult?: DmResult };

function setup(opts: SetupOptions = {}) {
  const app = fakeApp();
  const ctx = fakeCtx({ config: opts.viewing === false ? {} : { memoryViewEnabled: true }, now: NOW, site: opts.site, dmResult: opts.dmResult });
  createMemoryModule().register(app, ctx);
  const send = async (event: Record<string, unknown>) => {
    await app.events.get("message")?.({ event });
  };
  return { app, ctx, send };
}

type Setup = ReturnType<typeof setup>;
const lastSay = (s: Setup): string => s.ctx.says.at(-1)?.text ?? "";
const callsTo = (s: Setup, method: string) => s.ctx.site.calls.filter((c) => c.method === method);
const fact = (content: Pick<MemoryFact, "id" | "text">): MemoryFact => ({ ...content, sourceTs: "1700000000.000001", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });

type UserInfo = (args: { user: string }) => Promise<unknown>;
// Replaces the fake client's users.info. The module's Slack wrapper calls it at call time, so the replacement is seen.
function setUserInfo(s: Setup, info: UserInfo): void {
  (s.app.client as unknown as { users: { info: UserInfo } }).users.info = info;
}

test("by default memory viewing and admin lookup reply privately without reading facts", async () => {
  const s = setup({ viewing: false });
  await s.send(dm("memory"));
  await s.send(dm("memory show"));
  await s.send(dm("memory lookup " + MENTION_OF_MEMBER + " checking a report", ADMIN_ID));
  expect(s.ctx.says).toEqual(Array.from({ length: 3 }, () => ({ channel: DM, text: replies.VIEW_OFF })));
  expect(callsTo(s, "memory")).toHaveLength(0);
  expect(s.ctx.dms).toEqual([]);
});

describe("memory module: commands in direct messages", () => {
  test("registers the direct message handler and memory off removes historical facts", async () => {
    const s = setup({ viewing: false });
    await s.send(dm("memory off"));
    expect(callsTo(s, "setMemoryConsent")[0]?.args).toEqual([MEMBER_ID, false]);
    expect(lastSay(s)).toContain("Memory is off for you.");
  });

  test("memory off says nothing was deleted when the platform refuses", async () => {
    const s = setup({ site: { setMemoryConsent: async () => { throw new SiteError("store_unavailable", 503); } } });
    await s.send(dm("memory off"));
    expect(lastSay(s)).toBe(replies.OFF_UNSAVED);
  });

  test("memory show lists the facts with their ids and hides the ones that fail the identity check", async () => {
    const s = setup({ site: { memory: async () => ({ optedIn: true, facts: [fact({ id: "f1", text: "likes robots" }), fact({ id: "f2", text: "is 14" })] }) } });
    await s.send(dm("memory"));
    expect(lastSay(s)).toContain("likes robots");
    expect(lastSay(s)).not.toContain("is 14");
    expect(lastSay(s)).toContain("1 stored fact did not pass the identity check");
  });

  test("memory delete says deleted only when the platform removed a fact", async () => {
    const none = setup({ site: { forgetMemory: async () => ({ removed: 0 }) } });
    await none.send(dm("memory delete nope"));
    expect(lastSay(none)).toBe(replies.NO_SUCH_FACT);
    const removedArgs: unknown[][] = [];
    const one = setup({ viewing: false, site: { forgetMemory: async (...args: unknown[]) => { removedArgs.push(args); return { removed: 1 }; } } });
    await one.send(dm("memory delete f1"));
    expect(lastSay(one)).toBe(replies.DELETED_ONE);
    expect(removedArgs).toEqual([[MEMBER_ID, "f1"]]);
    const failed = setup({ site: { forgetMemory: async () => { throw new SiteError("store_unavailable", 503); } } });
    await failed.send(dm("memory delete f1"));
    expect(lastSay(failed)).toBe(replies.DELETE_FAILED);
  });

  test("a delete with an id the platform refuses as malformed says no fact has that id", async () => {
    const s = setup({ site: { forgetMemory: async () => { throw new SiteError("invalid_request", 400); } } });
    await s.send(dm("memory delete a/b.c"));
    expect(lastSay(s)).toBe(replies.NO_SUCH_FACT);
  });

  test("memory delete all reports the count the platform removed, and a delete with no id is a usage line", async () => {
    const s = setup({ viewing: false, site: { forgetMemory: async () => ({ removed: 3 }) } });
    await s.send(dm("memory delete all"));
    expect(lastSay(s)).toBe("Deleted 3 stored facts.");
    await s.send(dm("memory delete"));
    expect(lastSay(s)).toBe(replies.USAGE_DELETE);
  });
});

describe("memory module: admin lookup and purge", () => {
  test("a person who is not an admin is refused a lookup, and the refusal is audited", async () => {
    const s = setup();
    await s.send(dm(`memory lookup ${MENTION_OF_MEMBER} checking a report`, MEMBER_ID));
    expect(lastSay(s)).toBe(replies.ADMIN_ONLY_LOOKUP);
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ actorSlackId: MEMBER_ID, action: "memory_lookup", result: "denied", reason: "not_admin" });
    expect(callsTo(s, "memory")).toHaveLength(0);
  });

  test("an admin lookup without a reason is refused and audited", async () => {
    const s = setup();
    await s.send(dm(`memory lookup ${MENTION_OF_MEMBER}`, ADMIN_ID));
    expect(lastSay(s)).toBe(replies.REASON_REQUIRED);
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ action: "memory_lookup", result: "denied", reason: "no_reason", targetSlackId: MEMBER_ID });
  });

  test("an admin lookup passes the reason to the platform, shows the facts, and tells the person", async () => {
    const asked: unknown[][] = [];
    const s = setup({ site: { memory: async (...args: unknown[]) => { asked.push(args); return { optedIn: true, facts: [fact({ id: "f1", text: "likes robots" })] }; } } });
    await s.send(dm(`memory lookup ${MENTION_OF_MEMBER} checking a report`, ADMIN_ID));
    expect(asked).toEqual([[MEMBER_ID, ADMIN_ID, "checking a report"]]);
    expect(lastSay(s)).toContain("likes robots");
    expect(s.ctx.dms).toEqual([{ slackId: MEMBER_ID, text: replies.LOOKED_AT_NOTICE }]);
    expect(s.ctx.site.audits).toHaveLength(0);
  });

  test("a lookup the platform refuses shows nothing, tells nobody, and is audited", async () => {
    const s = setup({ site: { memory: async () => { throw new SiteError("audit_unavailable", 503); } } });
    await s.send(dm(`memory lookup ${MENTION_OF_MEMBER} checking a report`, ADMIN_ID));
    expect(lastSay(s)).toBe(replies.LOOKUP_FAILED);
    expect(s.ctx.dms).toHaveLength(0);
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ action: "memory_lookup", result: "error", reason: "audit_unavailable" });
  });

  test("when the notice to the person cannot be sent, the admin is told", async () => {
    const s = setup({ site: { memory: async () => ({ optedIn: false, facts: [] }) }, dmResult: { ok: false, code: "user_not_found", final: true } });
    await s.send(dm(`memory lookup ${MENTION_OF_MEMBER} checking a report`, ADMIN_ID));
    expect(lastSay(s)).toBe(replies.NOTICE_FAILED);
  });

  test("a purge removes the person's facts and is audited with the reason", async () => {
    const purged: unknown[][] = [];
    const s = setup({ viewing: false, site: { forgetMemory: async (...args: unknown[]) => { purged.push(args); return { removed: 2 }; } } });
    await s.send(dm(`memory purge ${MENTION_OF_MEMBER} asked by the owner`, ADMIN_ID));
    expect(purged).toEqual([[MEMBER_ID]]);
    expect(lastSay(s)).toContain("Removed 2 stored facts");
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ actorSlackId: ADMIN_ID, action: "memory_purged", targetSlackId: MEMBER_ID, result: "ok", reason: "asked by the owner" });
  });

  test("a purge the platform refuses says nothing was deleted, and is audited as an error", async () => {
    const s = setup({ site: { forgetMemory: async () => { throw new SiteError("store_unavailable", 503); } } });
    await s.send(dm(`memory purge ${MENTION_OF_MEMBER} asked by the owner`, ADMIN_ID));
    expect(lastSay(s)).toBe(replies.PURGE_FAILED);
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ action: "memory_purged", result: "error", reason: "store_unavailable" });
  });

  test("a purge by a person who is not an admin is refused and audited", async () => {
    const s = setup();
    await s.send(dm(`memory purge ${MENTION_OF_MEMBER} a reason`, MEMBER_ID));
    expect(lastSay(s)).toBe(replies.ADMIN_ONLY_PURGE);
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ actorSlackId: MEMBER_ID, action: "memory_purged", result: "denied", reason: "not_admin" });
    expect(callsTo(s, "forgetMemory")).toHaveLength(0);
  });

});
