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
