import { describe, expect, test } from "bun:test";
import { BOT_USER_ID, CHANNEL, HELP_CHANNEL, HELPER_ID, MEMBER_ID, fakeApp, fakeCtx, fakeLog, fakeSite } from "../_testkit";
import reactDelete, { createReactDelete, type ReactDeleteDeps } from "./index";
import { deleteTarget, type ReactionAdded } from "./rules";

const EMOJI = "wastebasket";
const TS = "1700000000.000100";

function reaction(over: Partial<ReactionAdded> = {}): ReactionAdded {
  return { type: "reaction_added", user: HELPER_ID, reaction: EMOJI, item: { type: "message", channel: CHANNEL, ts: TS }, item_user: BOT_USER_ID, ...over };
}

// The deletion and its audit line are written in the background; poll for them, with a limit.
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !done(); i += 1) await new Promise<void>((resolve) => setTimeout(resolve, 10));
}

describe("registration", () => {
  test("with the setting empty, no reaction handler is registered", () => {
    const app = fakeApp();
    reactDelete.register(app, fakeCtx({ config: { deleteReactionEmoji: "" } }));
    expect(app.events.has("reaction_added")).toBe(false);
  });

  test("with the setting given, a helper's reaction on a bot message is deleted through the registered handler", async () => {
    const app = fakeApp();
    const ctx = fakeCtx({ config: { deleteReactionEmoji: EMOJI } });
    reactDelete.register(app, ctx);
    const handler = app.events.get("reaction_added");
    if (!handler) throw new Error("no reaction_added handler registered");
    await handler({ event: reaction() });
    await until(() => ctx.site.audits.length > 0);
    expect(app.deleted).toEqual([{ channel: CHANNEL, ts: TS }]);
    expect(ctx.site.audits).toEqual([{ actorSlackId: HELPER_ID, actorKind: "staff", action: "bot_message_deleted", result: "ok" }]);
  });
});

type Removal = { channel: string; ts: string };

function setup(opts: { emoji?: string; helpers?: string[]; removeCode?: string; helpChannelId?: string } = {}) {
  const removals: Removal[] = [];
  const site = fakeSite();
  const log = fakeLog();
  const helpers = new Set(opts.helpers ?? [HELPER_ID]);
  const deps: ReactDeleteDeps = {
    emoji: opts.emoji ?? EMOJI,
    helpChannelId: opts.helpChannelId ?? HELP_CHANNEL,
    botUserId: BOT_USER_ID,
    isHelper: async (id) => helpers.has(id),
    web: {
      async remove(channel, ts) {
        removals.push({ channel, ts });
        return opts.removeCode ? { ok: false, code: opts.removeCode, final: true } : { ok: true, value: null };
      },
    },
    site,
    log,
  };
  return { handler: createReactDelete(deps), removals, site, log };
}

describe("deleteTarget", () => {
  const opts = { emoji: EMOJI, helpChannelId: HELP_CHANNEL, botUserId: BOT_USER_ID };

  test("the configured emoji on a message the bot posted outside the help channel is a target", () => {
    expect(deleteTarget(reaction(), opts)).toEqual({ channel: CHANNEL, ts: TS, reactor: HELPER_ID });
  });

  test("any other emoji, an empty setting, a file, a message from someone else, or the help channel is not", () => {
    expect(deleteTarget(reaction({ reaction: "eyes" }), opts)).toBeNull();
    expect(deleteTarget(reaction(), { ...opts, emoji: "" })).toBeNull();
    expect(deleteTarget(reaction({ item: { type: "file", channel: CHANNEL, ts: TS } }), opts)).toBeNull();
    expect(deleteTarget(reaction({ item_user: MEMBER_ID }), opts)).toBeNull();
    expect(deleteTarget(reaction({ item_user: undefined }), opts)).toBeNull();
    expect(deleteTarget(reaction({ item: { type: "message", channel: HELP_CHANNEL, ts: TS } }), opts)).toBeNull();
  });
});

describe("delete a bot message by reaction", () => {
  test("a helper's reaction deletes the bot's message and is recorded as ok, with no message text", async () => {
    const { handler, removals, site } = setup();
    await handler.onReaction(reaction());
    expect(removals).toEqual([{ channel: CHANNEL, ts: TS }]);
    expect(site.audits).toEqual([{ actorSlackId: HELPER_ID, actorKind: "staff", action: "bot_message_deleted", result: "ok" }]);
  });

  test("a member's reaction does nothing: no deletion, no reply, no audit line", async () => {
    const { handler, removals, site, log } = setup();
    await handler.onReaction(reaction({ user: MEMBER_ID }));
    expect(removals).toEqual([]);
    expect(site.audits).toEqual([]);
    expect(log.events).toEqual([]);
  });

  test("a reaction in the help channel never deletes a ticket message", async () => {
    const { handler, removals } = setup();
    await handler.onReaction(reaction({ item: { type: "message", channel: HELP_CHANNEL, ts: TS } }));
    expect(removals).toEqual([]);
  });

  test("the feature is off with an empty setting", async () => {
    const { handler, removals } = setup({ emoji: "" });
    await handler.onReaction(reaction());
    expect(removals).toEqual([]);
  });

  test("a message that is already gone stops quietly, with no audit line and no warning", async () => {
    const { handler, site, log } = setup({ removeCode: "message_not_found" });
    await handler.onReaction(reaction());
    expect(site.audits).toEqual([]);
    expect(log.events).toEqual([]);
  });

  test("a refused deletion is logged, recorded as an error, and not retried", async () => {
    const { handler, removals, site, log } = setup({ removeCode: "cant_delete_message" });
    await handler.onReaction(reaction());
    expect(removals).toHaveLength(1);
    expect(log.events).toEqual([{ level: "warn", event: "reactdelete.failed", fields: { code: "cant_delete_message" } }]);
    expect(site.audits).toEqual([{ actorSlackId: HELPER_ID, actorKind: "staff", action: "bot_message_deleted", result: "error", reason: "cant_delete_message" }]);
  });

  test("the feature only talks to the site to write the audit line", async () => {
    const { handler, site } = setup();
    await handler.onReaction(reaction());
    expect(site.calls.map((c) => c.method)).toEqual(["recordAudit"]);
  });
});
