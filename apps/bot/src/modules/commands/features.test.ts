import { describe, expect, test } from "bun:test";
import { SiteError } from "../../types";
import { createFakeModelGate } from "../../contracts/fakes";
import { ADMIN_ID, CHANNEL, HELPER_ID, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createCatalog } from "./catalog";
import { createCommandsModule } from "./index";
import { coinText, helpStatsText, randomBit } from "./rules";

const STATS = { total: 12, open: 4, resolved: 8, asOf: "2026-12-07T10:00:00.000Z" };
const LOG_CHANNEL = "C0000000LOG";
// The ship log and the audit lines are written in the background, after the reply. The Slack helper paces one channel at a time
// (about a second between calls), so the ship log's post can come a second after the join. Poll for it, with a limit.
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !done(); i += 1) await new Promise<void>((resolve) => setTimeout(resolve, 10));
}

type Sent = { text: string; response_type?: string };
type App = ReturnType<typeof fakeApp>;

async function setup(opts: Parameters<typeof fakeCtx>[0] = {}) {
  const app = fakeApp();
  const ctx = fakeCtx(opts);
  await createCommandsModule(createCatalog()).register(app, ctx);
  return { app, ctx };
}

async function run(app: App, name: string, text: string, user = MEMBER_ID): Promise<Sent[]> {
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

describe("fun fact", () => {
  test("replies with one fact, privately", async () => {
    const { app } = await setup({ ai: createFakeModelGate({ reply: "Honey never spoils." }) });
    const sent = await run(app, "/loadout-funfact", "");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(String(sent[0]?.text)).toBe("Honey never spoils.");
  });
});

describe("coin flip", () => {
  test("replies with one side, privately", async () => {
    const { app } = await setup();
    const sent = await run(app, "/loadout-coinflip", "");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(["Heads.", "Tails."]).toContain(String(sent[0]?.text));
  });

  test("the side comes from a crypto random bit, and both sides can come up", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i += 1) {
      const bit = randomBit();
      expect([0, 1]).toContain(bit);
      seen.add(bit);
    }
    expect(seen.size).toBe(2);
    expect<string>(coinText(0)).toBe("Heads.");
    expect<string>(coinText(1)).toBe("Tails.");
  });

  test("the command is listed for everyone and shares the per-person limit", async () => {
    const { app } = await setup();
    const help = await run(app, "/loadout-help", "");
    expect(help[0]?.text).toContain("/loadout-coinflip: ");
    for (let i = 0; i < 10; i += 1) await run(app, "/loadout-coinflip", "");
    const eleventh = await run(app, "/loadout-coinflip", "");
    expect(eleventh[0]?.text).toContain("Too many commands");
  });
});

describe("helper statistics", () => {
  test("a helper gets the three totals and the read time, privately", async () => {
    const { app } = await setup({ site: { ticketStatsResult: STATS }, helpers: [HELPER_ID] });
    const sent = await run(app, "/loadout-helpstats", "", HELPER_ID);
    expect(sent).toEqual([{ text: helpStatsText(STATS), response_type: "ephemeral" }]);
    expect(sent[0]?.text).toContain("12");
    expect(sent[0]?.text).toContain("2026-12-07T10:00:00.000Z");
  });

  test("admins see the counts too", async () => {
    const { app } = await setup({ site: { ticketStatsResult: STATS } });
    const sent = await run(app, "/loadout-helpstats", "", ADMIN_ID);
    expect(sent[0]?.text).toBe(helpStatsText(STATS));
  });

  test("a member is refused and the site is not asked", async () => {
    const { app, ctx } = await setup({ site: { ticketStatsResult: STATS } });
    const sent = await run(app, "/loadout-helpstats", "", MEMBER_ID);
    expect(sent[0]?.text).toBe("Only helpers can see the ticket counts.");
    expect(ctx.site.calls.some((c) => c.method === "ticketStats")).toBe(false);
  });

  test("when the counts cannot be read it says so and shows no numbers", async () => {
    const { app, ctx } = await setup({ site: { ticketStatsResult: new SiteError("network", 0) }, helpers: [HELPER_ID] });
    const sent = await run(app, "/loadout-helpstats", "", HELPER_ID);
    expect(sent[0]?.text).toContain("unavailable");
    expect(sent[0]?.text).toContain("Try again later");
    expect(sent[0]?.text).not.toMatch(/\d/);
    expect(ctx.log.events.some((e) => e.event === "helpstats.unavailable")).toBe(true);
  });

  test("the command is listed for helpers only", async () => {
    const { app } = await setup();
    const help = await run(app, "/loadout-help", "");
    expect(help[0]?.text).toContain("/loadout-helpstats (helpers): ");
  });
});

describe("staff actions are audited", () => {
  test("a non-admin adding a helper is refused, recorded as denied with the target, and nothing changes", async () => {
    const { app, ctx } = await setup({ helpers: [HELPER_ID] });
    const sent = await run(app, "/loadout-addhelper", "<@U0000000009>", HELPER_ID);
    expect(sent[0]?.text).toBe("Only admins can change the helper list.");
    expect(ctx.site.audits).toEqual([
      { actorSlackId: HELPER_ID, actorKind: "staff", action: "helper_added", targetSlackId: "U0000000009", result: "denied", reason: "not_admin" },
    ]);
    expect(ctx.site.calls.some((c) => c.method === "addHelper")).toBe(false);
  });

  test("a denied attempt with no usable target is still recorded, without a target", async () => {
    const { app, ctx } = await setup();
    await run(app, "/loadout-removehelper", "nobody", MEMBER_ID);
    expect(ctx.site.audits).toEqual([{ actorSlackId: MEMBER_ID, actorKind: "staff", action: "helper_removed", result: "denied", reason: "not_admin" }]);
  });

  test("a successful change is not recorded by the bot, because the site records it itself", async () => {
    const { app, ctx } = await setup();
    const sent = await run(app, "/loadout-addhelper", "<@U0000000009>", ADMIN_ID);
    await settle();
    expect(sent[0]?.text).toContain("Added");
    expect(ctx.site.audits).toEqual([]);
  });

  test("a failed removal is recorded as an error, and the person still gets the usual reply", async () => {
    const { app, ctx } = await setup({ site: { removeHelper: async () => { throw new SiteError("forbidden", 403); } } });
    const sent = await run(app, "/loadout-removehelper", "<@U0000000009>", ADMIN_ID);
    expect(sent[0]?.text).toContain("Something went wrong");
    expect(ctx.site.audits).toEqual([
      { actorSlackId: ADMIN_ID, actorKind: "staff", action: "helper_removed", targetSlackId: "U0000000009", result: "error", reason: "forbidden" },
    ]);
  });

  test("a failing audit write does not change the helper change", async () => {
    const { app, ctx } = await setup({ site: { auditError: new SiteError("network", 0) } });
    const sent = await run(app, "/loadout-addhelper", "<@U0000000009>", MEMBER_ID);
    await settle();
    expect(sent[0]?.text).toBe("Only admins can change the helper list.");
    expect(ctx.log.events.some((e) => e.event === "audit_write_failed")).toBe(true);
  });
});

describe("ship log", () => {
  const ship = { projectId: "p1", title: "Synth", url: "https://loadout.example/p/1", approvedAt: "2026-12-06T09:00:00.000Z" };

  test("a posted ship is also logged as one line in the log channel", async () => {
    const { app, ctx } = await setup({ config: { logChannelId: LOG_CHANNEL }, site: { ships: [ship] } });
    const sent = await run(app, "/loadout-ship", "my first synth");
    await until(() => app.posts.length > 0);
    expect(sent[0]?.text).toBe("Posted.");
    expect(ctx.says).toHaveLength(1);
    expect(app.posts).toEqual([{ channel: LOG_CHANNEL, text: "Ship announced by Ada at 2026-11-18 12:00 UTC." }]);
    expect(app.posts[0]?.text).not.toContain("synth");
  });

  test("with no log channel nothing is logged", async () => {
    const { app } = await setup({ site: { ships: [ship] } });
    await run(app, "/loadout-ship", "my first synth");
    expect(app.posts).toEqual([]);
  });

  test("a failed log post does not change what the person sees", async () => {
    const { app, ctx } = await setup({ config: { logChannelId: LOG_CHANNEL }, site: { ships: [ship] } });
    app.postFails = true;
    const sent = await run(app, "/loadout-ship", "my first synth");
    await until(() => ctx.log.events.some((e) => e.level === "warn"));
    expect(sent[0]?.text).toBe("Posted.");
    expect(ctx.says).toHaveLength(1);
    expect(ctx.log.events.some((e) => e.level === "warn")).toBe(true);
  });

  test("a ship that was not posted is not logged", async () => {
    const { app, ctx } = await setup({ config: { logChannelId: LOG_CHANNEL }, site: { ships: [ship] }, say: false });
    const sent = await run(app, "/loadout-ship", "my first synth");
    expect(sent[0]?.text).toContain("could not post");
    expect(app.posts).toEqual([]);
    expect(ctx.says).toHaveLength(0);
  });
});
