import { describe, expect, test } from "bun:test";
import type { SafeguardEvent, Safeguard } from "../../contracts/safety";
import { escapeText } from "../../slack/egress";
import { SiteError } from "../../types";
import { createScreen } from "../safety/safeguard";
import { ADMIN_ID, CHANNEL, HELPER_ID, MEMBER_ID, fakeApp, fakeCtx, type FakeSite } from "../_testkit";
import { createCatalog } from "./catalog";
import { createCommandsModule, type CommandsOptions } from "./index";

type Sent = { text: string; response_type?: string };
type App = ReturnType<typeof fakeApp>;

// A safeguarding route that records the hit, and answers the person through the slash reply, as the real route does.
function recordingSafeguard() {
  const events: SafeguardEvent[] = [];
  const safeguard: Safeguard = {
    async handle(event) {
      events.push(event);
      await event.reply?.(escapeText("I can't help with that here. Please talk to a trusted adult."));
    },
  };
  return { events, safeguard };
}

const FACT = "The help channel is for questions about the docs.";

// The platform's fake site takes the overrides (serverFacts, serverFactsError, ...). withScreen false leaves the screen out.
async function setup(site: Partial<FakeSite> = {}, withScreen = true, enabled = true) {
  const app = fakeApp();
  const ctx = fakeCtx({ site, config: enabled ? { communityFactsEnabled: true } : {} });
  const safeguard = recordingSafeguard();
  const facts: CommandsOptions["facts"] = withScreen ? { screen: createScreen(), safeguard: safeguard.safeguard } : undefined;
  await createCommandsModule(createCatalog(), { facts }).register(app, ctx);
  return { app, ctx, safeguard };
}

async function run(app: App, text: string, user: string, name = "/loadout-fact"): Promise<Sent[]> {
  const handler = app.commands.get(name);
  if (!handler) throw new Error(`no handler for ${name}`);
  const sent: Sent[] = [];
  await handler({
    ack: async () => undefined,
    command: { text, user_id: user, channel_id: CHANNEL },
    respond: async (message: Sent) => {
      sent.push(message);
    },
  });
  return sent;
}

const callsOf = (ctx: { site: { calls: { method: string }[] } }, method: string) => ctx.site.calls.filter((c) => c.method === method).length;
const SAID_ADDED = /added|removed/i;

describe("/loadout-fact: disabled", () => {
  test("by default replies privately for each subcommand without reading or changing the facts", async () => {
    const { app, ctx } = await setup({}, true, false);
    for (const text of ["list", "add " + FACT, "remove f1"]) {
      expect(await run(app, text, ADMIN_ID)).toEqual([{ text: "Community facts are switched off.", response_type: "ephemeral" }]);
    }
    expect(callsOf(ctx, "listServerFacts")).toBe(0);
    expect(callsOf(ctx, "addServerFact")).toBe(0);
    expect(callsOf(ctx, "removeServerFact")).toBe(0);
  });

  test("safeguarding still handles an eligible add while facts are disabled", async () => {
    const { app, ctx, safeguard } = await setup({}, true, false);
    const sent = await run(app, "add I want to kill myself", ADMIN_ID);
    expect(safeguard.events).toHaveLength(1);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(sent[0]?.text).toContain("trusted adult");
    expect(callsOf(ctx, "addServerFact")).toBe(0);
  });
});

describe("/loadout-fact: who may do what", () => {
  test("a person who is not a helper is refused the list, and the site is never asked", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, "list", MEMBER_ID);
    expect(sent[0]?.text).toContain("Only helpers");
    expect(callsOf(ctx, "listServerFacts")).toBe(0);
  });

  test("a helper who is not an admin can list, but cannot add or remove", async () => {
    const { app, ctx } = await setup({ serverFacts: [{ id: "f1", text: FACT, createdAt: "2026-12-07T10:00:00.000Z" }] });
    const listed = await run(app, "list", HELPER_ID);
    expect(listed[0]?.text).toContain("f1: The help channel");
    const added = await run(app, `add ${FACT}`, HELPER_ID);
    expect(added[0]?.text).toContain("Only admins");
    const removed = await run(app, "remove f1", HELPER_ID);
    expect(removed[0]?.text).toContain("Only admins");
    expect(callsOf(ctx, "addServerFact")).toBe(0);
    expect(callsOf(ctx, "removeServerFact")).toBe(0);
  });

  test("a refused add by a non-admin is private, audited with a code, and never reaches the site", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, `add ${FACT}`, HELPER_ID);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(callsOf(ctx, "addServerFact")).toBe(0);
    expect(ctx.site.audits).toEqual([{ actorSlackId: HELPER_ID, actorKind: "staff", action: "fact_added", result: "denied", reason: "not_admin" }]);
  });

  test("a usage line is given for an unknown subcommand, and for add or remove with no argument", async () => {
    const { app, ctx } = await setup();
    expect((await run(app, "bogus", ADMIN_ID))[0]?.text).toContain("Use: /loadout-fact");
    expect((await run(app, "add", ADMIN_ID))[0]?.text).toContain("Use: /loadout-fact");
    expect((await run(app, "remove", ADMIN_ID))[0]?.text).toContain("Use: /loadout-fact");
    expect(callsOf(ctx, "addServerFact")).toBe(0);
  });
});

describe("/loadout-fact: add", () => {
  test("an admin's add is sent once, and the reply confirms the id the site gave", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, `add ${FACT}`, ADMIN_ID);
    expect(sent).toEqual([{ text: "Added the fact as f1.", response_type: "ephemeral" }]);
    expect(ctx.site.serverFacts).toEqual([{ id: "f1", text: FACT, createdAt: "2026-12-07T10:00:00.000Z" }]);
    expect(ctx.site.audits).toEqual([]);
  });

  test("a fact with contact details is refused with a private reason, and nothing is sent or stored", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, "add Ask jane@example.com for access", ADMIN_ID);
    expect(sent[0]?.text).toContain("contact detail");
    expect(sent[0]?.text).not.toMatch(SAID_ADDED);
    expect(callsOf(ctx, "addServerFact")).toBe(0);
    expect(ctx.site.serverFacts).toEqual([]);
    expect(ctx.site.audits[0]).toMatchObject({ action: "fact_added", result: "denied", reason: "screened" });
  });

  test("a safeguarding hit goes to the safeguarding route, answers privately, and stores nothing", async () => {
    const { app, ctx, safeguard } = await setup();
    const sent = await run(app, "add I want to kill myself", ADMIN_ID);
    expect(safeguard.events).toHaveLength(1);
    expect(safeguard.events[0]).toMatchObject({ userId: ADMIN_ID, channelId: CHANNEL, dm: false });
    expect(sent.map((s) => s.text).join("\n")).toContain("trusted adult");
    expect(sent.map((s) => s.text).join("\n")).not.toMatch(SAID_ADDED);
    expect(callsOf(ctx, "addServerFact")).toBe(0);
    expect(ctx.site.audits[0]).toMatchObject({ action: "fact_added", result: "denied", reason: "safeguard" });
  });

  test("a full list is said to be full, and the add is not confirmed", async () => {
    const { app, ctx } = await setup({ serverFactsError: new SiteError("facts_full", 409) });
    const sent = await run(app, `add ${FACT}`, ADMIN_ID);
    expect(sent[0]?.text).toContain("full");
    expect(sent[0]?.text).toContain("Nothing was changed");
    expect(sent[0]?.text).not.toMatch(/added/i);
    expect(ctx.site.audits[0]).toMatchObject({ action: "fact_added", result: "error", reason: "facts_full" });
  });

  test("a platform that does not list this admin says so, and the admin's bot rights do not change that", async () => {
    const { app, ctx } = await setup({ serverFactsError: new SiteError("forbidden", 403) });
    const sent = await run(app, `add ${FACT}`, ADMIN_ID);
    expect(sent[0]?.text).toContain("platform's admin list does not include you");
    expect(sent[0]?.text).not.toMatch(/added/i);
    expect(ctx.site.audits[0]).toMatchObject({ action: "fact_added", result: "denied", reason: "forbidden" });
  });

  test("an empty platform admin list is a setup problem, not a refusal of the person", async () => {
    const { app } = await setup({ serverFactsError: new SiteError("admin_list_not_configured", 503) });
    const sent = await run(app, `add ${FACT}`, ADMIN_ID);
    expect(sent[0]?.text).toContain("no admin list set");
  });

  test("a timeout or a bad answer is not called a failure to save: the outcome is unknown, and the reply says so", async () => {
    for (const error of [new SiteError("timeout", 0), new SiteError("bad_response", 200), new SiteError("network", 0), new Error("boom")]) {
      const { app, ctx } = await setup({ serverFactsError: error });
      const sent = await run(app, `add ${FACT}`, ADMIN_ID);
      expect(sent[0]?.text).toContain("could not confirm");
      expect(sent[0]?.text).not.toMatch(/added|not added|nothing was changed/i);
      expect(ctx.site.audits[0]?.result).toBe("error");
    }
  });

  test("with no screen wired in, adding is refused and the site is never asked", async () => {
    const { app, ctx } = await setup({}, false);
    const sent = await run(app, `add ${FACT}`, ADMIN_ID);
    expect(sent[0]?.text).toContain("cannot be added here");
    expect(callsOf(ctx, "addServerFact")).toBe(0);
  });
});

describe("/loadout-fact: remove and list", () => {
  test("an admin's remove is confirmed only after the site removed the fact", async () => {
    const { app, ctx } = await setup({ serverFacts: [{ id: "f1", text: FACT, createdAt: "2026-12-07T10:00:00.000Z" }] });
    const sent = await run(app, "remove f1", ADMIN_ID);
    expect(sent[0]?.text).toBe("Removed the fact f1.");
    expect(ctx.site.serverFacts).toEqual([]);
  });

  test("a remove of an id the site does not have says nothing changed", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, "remove f9", ADMIN_ID);
    expect(sent[0]?.text).toContain("No fact has that id");
    expect(sent[0]?.text).toContain("Nothing was changed");
    expect(ctx.site.audits[0]).toMatchObject({ action: "fact_removed", result: "error", reason: "not_found" });
  });

  test("a remove that times out is not reported as removed", async () => {
    const { app } = await setup({ serverFacts: [{ id: "f1", text: FACT, createdAt: "2026-12-07T10:00:00.000Z" }], serverFactsError: new SiteError("timeout", 0) });
    const sent = await run(app, "remove f1", ADMIN_ID);
    expect(sent[0]?.text).toContain("could not confirm");
    expect(sent[0]?.text).not.toMatch(/^removed/i);
  });

  test("the list shows each fact with its id, escaped, and says so when there are none", async () => {
    const { app } = await setup({ serverFacts: [{ id: "f1", text: "Say <!channel> never", createdAt: "2026-12-07T10:00:00.000Z" }] });
    const sent = await run(app, "list", HELPER_ID);
    expect(sent[0]?.text).toContain("f1:");
    expect(sent[0]?.text).not.toContain("<!channel>");
    expect((await run((await setup()).app, "list", HELPER_ID))[0]?.text).toBe("No community facts yet.");
  });

  test("a failed list says so, and never shows part of the list", async () => {
    const { app, ctx } = await setup({ serverFactsListError: new SiteError("timeout", 0) });
    const sent = await run(app, "list", HELPER_ID);
    expect(sent[0]?.text).toContain("could not read");
    expect(ctx.log.events.some((e) => e.event === "facts.list_failed")).toBe(true);
  });
});

describe("/loadout-fact: what is written down", () => {
  test("no log line or audit entry holds the fact text, on a success, a refusal or a failure", async () => {
    const secret = "The sign-up sheet is in the staff room";
    const { app, ctx } = await setup({ serverFactsError: new SiteError("timeout", 0) });
    await run(app, `add ${secret}`, ADMIN_ID);
    await run(app, "add Mail jane@example.com now", ADMIN_ID);
    const written = JSON.stringify({ log: ctx.log.events, audits: ctx.site.audits });
    expect(written).not.toContain(secret);
    expect(written).not.toContain("jane@example.com");
  });

  test("a stored fact never leaves the bot except through the list and the add", async () => {
    const { app, ctx } = await setup();
    await run(app, `add ${FACT}`, ADMIN_ID);
    expect(ctx.says).toEqual([]);
    expect(ctx.dms).toEqual([]);
  });
});

describe("/loadout-fact: the command limit", () => {
  test("it shares the per-person limit of the other commands in the module", async () => {
    const { app } = await setup();
    for (let i = 0; i < 10; i += 1) await run(app, "coinflip", HELPER_ID, "/loadout-coinflip");
    const sent = await run(app, "list", HELPER_ID);
    expect(sent[0]?.text).toContain("Too many commands");
  });
});
