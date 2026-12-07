import { describe, expect, test } from "bun:test";
import { createFakeSafeguard } from "../../contracts/fakes";
import type { SlackWeb } from "../../slack/app";
import { HELPER_ID, HELP_CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { wireDesk } from "./index";

const ok = async () => ({ ok: true, value: null });
const web = {
  react: ok, unreact: ok, remove: ok, ephemeral: ok, openModal: ok, dm: async () => ({ ok: true }),
  say: async () => ({ ts: "1700.2" }),
  post: async () => ({ ok: true, value: { ts: "1700.2" } }),
  update: async () => ({ ok: true, value: { ts: "1700.2" } }),
} as unknown as SlackWeb;

function setup() {
  const app = Object.assign(fakeApp(), { action() {}, view() {} });
  const ctx = fakeCtx();
  const answered: string[] = [];
  ctx.answer = async (question) => { answered.push(question); return null; };
  const safeguard = createFakeSafeguard();
  wireDesk(app, ctx, { emoji: { open: "eyes", resolved: "white_check_mark" }, web, safeguard, sleep: async () => {} });
  const handler = app.events.get("message");
  if (!handler) throw new Error("no handler");
  const methods = () => ctx.site.calls.map((call) => call.method);
  return { ctx, safeguard, answered, methods, send: (event: Record<string, unknown>) => handler({ event: { channel: HELP_CHANNEL, ...event } }) };
}

describe("help desk safeguarding", () => {
  test("a hit in a help-channel thread reply notifies for that message, is not stored on the ticket, and reaches no model", async () => {
    const t = setup();
    await t.send({ user: MEMBER_ID, ts: "1700.5", thread_ts: "1700.1", text: "honestly I want to kill myself" });
    expect(t.safeguard.events).toEqual([{ userId: MEMBER_ID, channelId: HELP_CHANNEL, messageTs: "1700.5", dm: false, kind: "self_harm" }]);
    expect(t.methods()).not.toContain("findTicketByMessage");
    expect(t.methods()).not.toContain("addTicketMessage");
    expect(t.answered).toEqual([]);
  });

  test("an ordinary thread reply is not reported and goes on to the ticket flow", async () => {
    const t = setup();
    await t.send({ user: MEMBER_ID, ts: "1700.5", thread_ts: "1700.1", text: "thanks, that fixed it" });
    expect(t.safeguard.events).toEqual([]);
    expect(t.methods()).toContain("findTicketByMessage");
  });

  test("a helper's thread reply is not screened", async () => {
    const t = setup();
    await t.send({ user: HELPER_ID, ts: "1700.5", thread_ts: "1700.1", text: "are you saying you want to kill yourself? please talk to us" });
    expect(t.safeguard.events).toEqual([]);
    expect(t.methods()).toContain("findTicketByMessage");
  });

  test("a hit in a new question opens no ticket and asks the docs nothing", async () => {
    const t = setup();
    await t.send({ user: MEMBER_ID, ts: "1700.1", text: "my dad hits me and I need help with the build" });
    expect(t.safeguard.events).toEqual([{ userId: MEMBER_ID, channelId: HELP_CHANNEL, messageTs: "1700.1", dm: false, kind: "abuse" }]);
    expect(t.methods()).not.toContain("createTicket");
    expect(t.answered).toEqual([]);
  });
});
