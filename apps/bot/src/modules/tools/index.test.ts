import { describe, expect, test } from "bun:test";
import { MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import tools from "./index";

async function run(name: string, text: string): Promise<{ text: string; response_type?: string }[]> {
  const app = fakeApp();
  const ctx = fakeCtx();
  await tools.register(app, ctx);
  const handler = app.commands.get(name);
  if (!handler) throw new Error(`no handler for ${name}`);
  const sent: { text: string; response_type?: string }[] = [];
  await handler({ ack: async () => undefined, command: { text, user_id: MEMBER_ID, channel_id: "C0000000003" }, respond: async (message: { text: string; response_type?: string }) => { sent.push(message); } });
  return sent;
}

describe("tools replies go through the slash reply and are escaped", () => {
  test("a usage line with angle brackets shows as typed, privately", async () => {
    const sent = await run("/loadout-remind", "");
    expect(sent).toEqual([{ text: "Use: /loadout-remind &lt;time&gt; &lt;text&gt;, for example /loadout-remind 10min stretch", response_type: "ephemeral" }]);
  });

  test("a reminder confirmation is escaped and ephemeral", async () => {
    const sent = await run("/loadout-remind", "10min stretch");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(sent[0]?.text).toBe("Got it. I will DM you in 10min.");
  });

  test("a countdown error is ephemeral", async () => {
    const sent = await run("/loadout-countdown", "");
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(sent[0]?.text).toContain("&lt;time&gt;");
  });
});

// Reminders, countdowns and polls share one limit of 10 uses a minute per person, like the other /loadout-* commands. A poll is a
// public post with reactions, so without it one person could flood a channel.
describe("tools commands are rate limited per person", () => {
  test("the eleventh tools command in a minute is refused, whichever command it is, and another person is not affected", async () => {
    const app = fakeApp();
    await tools.register(app, fakeCtx());
    const call = async (name: string, user = MEMBER_ID) => {
      const sent: { text: string }[] = [];
      await app.commands.get(name)!({ ack: async () => undefined, command: { text: "", user_id: user, channel_id: "C0000000003" }, respond: async (m: { text: string }) => { sent.push(m); } });
      return sent[0]?.text ?? "";
    };
    for (let i = 0; i < 4; i += 1) expect(await call("/loadout-remind")).toContain("Use:");
    for (let i = 0; i < 3; i += 1) expect(await call("/loadout-countdown")).toContain("&lt;time&gt;");
    for (let i = 0; i < 3; i += 1) expect(await call("/loadout-poll")).not.toContain("Too many");
    expect(await call("/loadout-poll")).toBe("Too many commands in a minute. Wait a moment and try again.");
    expect(await call("/loadout-remind")).toBe("Too many commands in a minute. Wait a moment and try again.");
    expect(await call("/loadout-remind", "U0000000099")).toContain("Use:");
  });
});
