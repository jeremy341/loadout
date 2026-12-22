import { describe, expect, test } from "bun:test";
import { ADMIN_ID, CHANNEL, HELP_CHANNEL, HELPER_ID, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createCatalog } from "./catalog";
import { createCommandsModule } from "./index";
import { COMMANDS, ensureCommands, latestShip, parseAsk, parseMentionId, shipMessage, validateShipText } from "./rules";

const OTHER_MEMBER = "U0000000OTH";

describe("ship rules", () => {
  test("text must be present and at most 200 characters", () => {
    expect(validateShipText("   ")).toMatchObject({ ok: false });
    expect(validateShipText("a".repeat(201))).toMatchObject({ ok: false });
    expect(validateShipText(" hello ")).toEqual({ ok: true, text: "hello" });
  });

  test("latest ship is the newest approvedAt", () => {
    const older = { projectId: "p1", title: "Old", url: "https://a.test", approvedAt: "2026-01-01T00:00:00.000Z" };
    const newer = { projectId: "p2", title: "New", url: "https://b.test", approvedAt: "2026-02-01T00:00:00.000Z" };
    expect(latestShip([older, newer])?.title).toBe("New");
    expect(latestShip([])).toBeNull();
  });

  test("message shape", () => {
    const ship = { projectId: "p", title: "Synth", url: "https://site.test/p", approvedAt: "2026-01-01T00:00:00.000Z" };
    expect<string>(shipMessage("U0000000004", ship, "it works")).toBe("<@U0000000004> shipped Synth: it works <https://site.test/p>");
  });

  test("builder text and the title cannot ping, link or break the message", () => {
    const ship = { projectId: "p", title: "<!here> Synth", url: "https://site.test/p><!channel>", approvedAt: "2026-01-01T00:00:00.000Z" };
    const text = shipMessage("U0000000004", ship, "<!channel> <@U0000000009> see evil.com <https://evil.test|click>");
    expect<string>(text).toBe("<@U0000000004> shipped &lt;!here&gt; Synth: &lt;!channel&gt; &lt;@U0000000009&gt; see evil[.]com &lt;https://evil[.]test|click&gt;");
    expect(text.match(/</g)).toHaveLength(1);
  });
});

describe("ask and mention parsing", () => {
  test("public is the first word only", () => {
    expect(parseAsk("public how do I start")).toEqual({ isPublic: true, question: "how do I start" });
    expect(parseAsk("PUBLIC")).toBeNull();
    expect(parseAsk("how public is it")).toEqual({ isPublic: false, question: "how public is it" });
    expect(parseAsk("   ")).toBeNull();
  });

  test("mentions with or without a name, and bad ids", () => {
    expect(parseMentionId("<@U0000000004|name>")).toBe("U0000000004");
    expect(parseMentionId("<@U0000000004>")).toBe("U0000000004");
    expect(parseMentionId("<@u1>")).toBeNull();
    expect(parseMentionId("just text")).toBeNull();
  });

  test("a bare member id works too, because Slack sends a plain @name when link escaping is off", () => {
    expect(parseMentionId("U0000000004")).toBe("U0000000004");
    expect(parseMentionId("  W0000000004  ")).toBe("W0000000004");
    expect(parseMentionId("@name")).toBeNull();
    expect(parseMentionId("u0000000004")).toBeNull();
  });

  test("exactly one person: extra words, two people, channels and bots are refused", () => {
    expect(parseMentionId("<@U0000000004> please")).toBeNull();
    expect(parseMentionId("<@U0000000004> <@U0000000005>")).toBeNull();
    expect(parseMentionId("U0000000004 U0000000005")).toBeNull();
    expect(parseMentionId("C0000000004")).toBeNull();
    expect(parseMentionId("<#C0000000004|general>")).toBeNull();
    expect(parseMentionId("B0000000004")).toBeNull();
  });
});

describe("command list", () => {
  test("every command name is listed once", () => {
    const names = COMMANDS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of ["/loadout-remind", "/loadout-countdown", "/loadout-poll", "/loadout-addhelper"]) expect(names).toContain(n);
  });

  test("ensureCommands adds once, accepts the same entry again and refuses a conflicting one", () => {
    const catalog = createCatalog();
    ensureCommands(catalog, COMMANDS);
    ensureCommands(catalog, COMMANDS);
    expect(catalog.size()).toBe(COMMANDS.length);
    const first = COMMANDS[0]!;
    expect(() => ensureCommands(catalog, [{ ...first, summary: "Something else." }])).toThrow();
  });
});

describe("command handlers", () => {
  const cmd = (name: string, text: string, user = MEMBER_ID) => ({ name, text, user_id: user, channel_id: CHANNEL });

  async function setup(opts: Parameters<typeof fakeCtx>[0] = {}) {
    const app = fakeApp();
    const ctx = fakeCtx({ ...opts, config: { docsAnswersEnabled: true, ...opts.config } });
    const catalog = createCatalog();
    await createCommandsModule(catalog).register(app, ctx);
    return { app, ctx, catalog };
  }

  async function run(app: ReturnType<typeof fakeApp>, name: string, c: ReturnType<typeof cmd>, respondFails = false) {
    const replies: { text: string; response_type?: string }[] = [];
    let acked = false;
    const handler = app.commands.get(name);
    if (!handler) throw new Error(`no handler for ${name}`);
    await handler({
      ack: async () => {
        acked = true;
      },
      command: { text: c.text, user_id: c.user_id, channel_id: c.channel_id },
      respond: async (m: { text: string; response_type?: string }) => {
        if (respondFails) throw new Error("expired response_url");
        replies.push(m);
      },
    });
    expect(acked).toBe(true);
    return replies;
  }

  test("registers the commands it owns, and no /loadout-me", async () => {
    const { app, ctx } = await setup();
    expect(app.commands.has("/loadout-lastship")).toBe(true);
    expect(app.commands.has("/loadout-me")).toBe(false);
    const replies = await run(app, "/loadout-lastship", cmd("/loadout-lastship", ""));
    expect(replies[0]?.text).toBe("You have no approved ships yet.");
    expect(replies[0]?.response_type).toBe("ephemeral");
    expect(ctx.stats.commandsRun).toBe(1);
  });

  test("lastship shows a mentioned member's latest ship, and anything that is not a mention gets the usage line", async () => {
    const asked: string[] = [];
    const { app } = await setup({ site: { lastShip: async (id: string) => { asked.push(id); return id === OTHER_MEMBER ? { projectId: "p1", title: "Synth", url: "https://site.test/p/1", approvedAt: "2026-12-01T00:00:00.000Z" } : null; } } });
    const theirs = await run(app, "/loadout-lastship", cmd("/loadout-lastship", `<@${OTHER_MEMBER}>`));
    expect(theirs[0]?.text).toContain(`<@${OTHER_MEMBER}>'s latest approved ship: Synth`);
    const none = await run(app, "/loadout-lastship", cmd("/loadout-lastship", `<@${HELPER_ID}>`));
    expect(none[0]?.text).toBe(`<@${HELPER_ID}> has no approved ships yet.`);
    const typed = await run(app, "/loadout-lastship", cmd("/loadout-lastship", "@ada"));
    expect(typed[0]?.text).toContain("Use: /loadout-lastship");
    expect(asked).toEqual([OTHER_MEMBER, HELPER_ID]);
  });

  test("help is built from the catalog at run time, so later registrations show up", async () => {
    const { app, catalog } = await setup();
    const before = await run(app, "/loadout-help", cmd("/loadout-help", ""));
    expect(before[0]?.text).toContain("/loadout-addhelper @user (admins)");
    expect(before[0]?.text).not.toContain("/loadout-late");
    catalog.add({ name: "/loadout-late", usage: "/loadout-late <x> ...", summary: "Added later.", audience: "everyone" });
    const after = await run(app, "/loadout-help", cmd("/loadout-help", ""));
    expect(after[0]?.text).toContain("/loadout-late &lt;x&gt; ...: Added later.");
    expect(after[0]?.text).toContain("/loadout-ask [public] &lt;question&gt;");
  });

  test("ship refuses without an approved ship and posts with one", async () => {
    const { app, ctx } = await setup();
    const none = await run(app, "/loadout-ship", cmd("/loadout-ship", "it works"));
    expect(none[0]?.text).toContain("approved ship");
    expect(ctx.says.length).toBe(0);

    ctx.site.ships = [{ projectId: "p", title: "Synth", url: "https://site.test/p", approvedAt: "2026-01-01T00:00:00.000Z" }];
    await run(app, "/loadout-ship", cmd("/loadout-ship", "it works"));
    expect(ctx.says[0]).toEqual({ channel: CHANNEL, text: `<@${MEMBER_ID}> shipped Synth: it works <https://site.test/p>` });
  });

  test("a ship post made of builder text cannot ping the channel", async () => {
    const { app, ctx } = await setup();
    ctx.site.ships = [{ projectId: "p", title: "<!channel>", url: "https://site.test/p", approvedAt: "2026-01-01T00:00:00.000Z" }];
    await run(app, "/loadout-ship", cmd("/loadout-ship", "<!channel> <!here> <@U0000000009> bit.ly/x"));
    const text = ctx.says[0]?.text ?? "";
    expect(text).not.toMatch(/<!/);
    expect(text).not.toContain("<@U0000000009>");
    expect(text).not.toContain("bit.ly");
    expect(text.startsWith(`<@${MEMBER_ID}> shipped`)).toBe(true);
  });

  // Slack sends &, < and > escaped and mentions as markup; the post shows them once, as the person typed them.
  test("a ship post shows Slack's escaped characters and mentions as typed, not escaped twice", async () => {
    const { app, ctx } = await setup();
    ctx.site.ships = [{ projectId: "p", title: "Synth", url: "https://site.test/p", approvedAt: "2026-01-01T00:00:00.000Z" }];
    await run(app, "/loadout-ship", cmd("/loadout-ship", "R&amp;D with <@U0000000009|ada> &lt;3"));
    expect(ctx.says[0]?.text).toBe(`<@${MEMBER_ID}> shipped Synth: R&amp;D with @ada &lt;3 <https://site.test/p>`);
  });

  test("ask passes the question to the docs as typed", async () => {
    const { app, ctx } = await setup();
    const asked: string[] = [];
    ctx.answer = async (question) => {
      asked.push(question);
      return null;
    };
    await run(app, "/loadout-ask", cmd("/loadout-ask", "is R&amp;D in <#C0000000009|help>?"));
    expect(asked).toEqual(["is R&D in #help?"]);
  });

  test("a docs notice is told to the asker privately and never posted, even for a public ask", async () => {
    const { app, ctx } = await setup();
    ctx.answer = async () => ({ text: "That detail is not published yet.", links: [], notice: true });
    const replies = await run(app, "/loadout-ask", cmd("/loadout-ask", "public what is the prize pool"));
    expect(ctx.says).toHaveLength(0);
    expect(replies).toEqual([{ text: "That detail is not published yet.", response_type: "ephemeral" }]);
  });

  test("helpers list is for helpers only; add helper is for admins only", async () => {
    const { app, ctx } = await setup({ helpers: [HELPER_ID] });
    ctx.site.helpers = [HELPER_ID];
    const denied = await run(app, "/loadout-helpers", cmd("/loadout-helpers", "", MEMBER_ID));
    expect(denied[0]?.text).toContain("Only helpers");
    const allowed = await run(app, "/loadout-helpers", cmd("/loadout-helpers", "", HELPER_ID));
    expect(allowed[0]?.text).toBe(`Helpers: <@${HELPER_ID}>`);

    const notAdmin = await run(app, "/loadout-addhelper", cmd("/loadout-addhelper", `<@${HELPER_ID}>`, MEMBER_ID));
    expect(notAdmin[0]?.text).toContain("Only admins");
    expect(ctx.site.calls.some((c) => c.method === "addHelper")).toBe(false);

    await run(app, "/loadout-addhelper", cmd("/loadout-addhelper", `<@${MEMBER_ID}|name>`, ADMIN_ID));
    expect(ctx.site.calls.find((c) => c.method === "addHelper")?.args).toEqual([ADMIN_ID, MEMBER_ID]);
  });

  test("a bare member id works for add and remove, and a bad one says what is accepted", async () => {
    const { app, ctx } = await setup();
    await run(app, "/loadout-addhelper", cmd("/loadout-addhelper", MEMBER_ID, ADMIN_ID));
    await run(app, "/loadout-removehelper", cmd("/loadout-removehelper", MEMBER_ID, ADMIN_ID));
    expect(ctx.site.calls.filter((c) => c.method === "addHelper" || c.method === "removeHelper")).toHaveLength(2);
    const bad = await run(app, "/loadout-addhelper", cmd("/loadout-addhelper", "@name", ADMIN_ID));
    expect(bad[0]?.text).toContain("member ID");
  });

  test("ask without a docs answer points at the help channel only when it is set", async () => {
    const { app } = await setup();
    const replies = await run(app, "/loadout-ask", cmd("/loadout-ask", "what is ore"));
    expect(replies[0]?.text).toContain(`<#${HELP_CHANNEL}>`);

    const bare = await setup({ config: { helpChannelId: "" } });
    const r2 = await run(bare.app, "/loadout-ask", cmd("/loadout-ask", "what is ore"));
    expect(r2[0]?.text).not.toContain("<#");
  });

  test("the public ask echo escapes the question and the answer", async () => {
    const { app, ctx } = await setup();
    ctx.answer = async () => ({ text: "Try <!channel> and <@U0000000009>", links: ["https://site.test/docs/ore", "https://site.test/x><!here>"] });
    await run(app, "/loadout-ask", cmd("/loadout-ask", "public <!channel> what is bit.ly/x <#C0000000009>?"));
    const text = ctx.says[0]?.text ?? "";
    expect(text).not.toMatch(/<!/);
    expect(text).not.toContain("<@U0000000009>");
    expect(text).not.toContain("<#C0000000009>");
    expect(text).not.toContain("bit.ly");
    expect(text).toContain(`<@${MEMBER_ID}> asked:`);
    expect(text).toContain("<https://site.test/docs/ore>");
    expect(text).not.toContain("<!here>");
  });

  test("the public ask echo cuts a very long question", async () => {
    const { app, ctx } = await setup();
    ctx.answer = async () => ({ text: "Ore is earned.", links: [] });
    await run(app, "/loadout-ask", cmd("/loadout-ask", `public what is ore ${"padding ".repeat(400)}`));
    const text = ctx.says[0]?.text ?? "";
    expect(text.length).toBeLessThan(500);
    expect(text).toContain("what is ore");
  });

  test("a docs citation path becomes an absolute site link", async () => {
    const { app, ctx } = await setup();
    ctx.answer = async () => ({ text: "Ore is earned.", links: ["/docs/ore"] });
    const replies = await run(app, "/loadout-ask", cmd("/loadout-ask", "what is ore"));
    expect(replies[0]?.text).toContain("<https://site.test/docs/ore>");
  });

  test("a private ask answers only through respond and escapes the answer", async () => {
    const { app, ctx } = await setup();
    ctx.answer = async () => ({ text: "x <!channel>", links: [] });
    const replies = await run(app, "/loadout-ask", cmd("/loadout-ask", "what is ore"));
    expect(ctx.says).toHaveLength(0);
    expect(replies[0]?.text).toBe("x &lt;!channel&gt;");
  });

  test("a failing respond is logged and never becomes a public post", async () => {
    const { app, ctx } = await setup({ helpers: [HELPER_ID] });
    ctx.site.ships = [{ projectId: "p", title: "Synth", url: "https://site.test/p", approvedAt: "2026-01-01T00:00:00.000Z" }];
    for (const [name, text] of [["/loadout-lastship", ""], ["/loadout-helpers", ""], ["/loadout-ask", "what is ore"], ["/loadout-stats", ""]] as const) {
      const replies = await run(app, name, cmd(name, text, HELPER_ID), true);
      expect(replies).toHaveLength(0);
    }
    expect(ctx.says).toHaveLength(0);
    expect(ctx.dms).toHaveLength(0);
    expect(ctx.log.events.filter((e) => e.event === "command.respond_failed").length).toBeGreaterThanOrEqual(4);
  });

  test("a failing respond after a failing handler still does not throw", async () => {
    const { app, ctx } = await setup({ site: { lastShip: async () => { throw new Error("boom"); } } });
    await run(app, "/loadout-lastship", cmd("/loadout-lastship", ""), true);
    expect(ctx.log.events.some((e) => e.event === "command.failed")).toBe(true);
    expect(ctx.says).toHaveLength(0);
  });

  test("ten commands a minute per person, then a polite refusal", async () => {
    const { app, ctx } = await setup();
    for (let i = 0; i < 10; i += 1) await run(app, "/loadout-stats", cmd("/loadout-stats", ""));
    const eleventh = await run(app, "/loadout-stats", cmd("/loadout-stats", ""));
    expect(eleventh[0]?.text).toContain("Too many commands");
    const other = await run(app, "/loadout-stats", cmd("/loadout-stats", "", HELPER_ID));
    expect(other[0]?.text).toContain("Since the last restart");
    ctx.clock.now = new Date(ctx.clock.now.getTime() + 61_000);
    const later = await run(app, "/loadout-stats", cmd("/loadout-stats", ""));
    expect(later[0]?.text).toContain("Since the last restart");
  });

  test("a site failure is answered politely and logged", async () => {
    const { app, ctx } = await setup({ site: { lastShip: async () => { throw new Error("boom"); } } });
    const replies = await run(app, "/loadout-lastship", cmd("/loadout-lastship", ""));
    expect(replies[0]?.text).toContain("Something went wrong");
    expect(ctx.log.events.some((e) => e.event === "command.failed")).toBe(true);
  });
});
