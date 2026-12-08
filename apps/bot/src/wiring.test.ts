import { describe, expect, test } from "bun:test";
import { createProductionModelGate, registerModulesSafely } from "./wiring";
import { fakeApp, fakeCtx } from "./modules/_testkit";
import { loadConfig } from "./config";

describe("optional startup registration", () => {
  test("logs a broken module and continues registering later modules", async () => {
    const app = fakeApp();
    const ctx = fakeCtx();
    const modules = [
      { name: "broken", register() { throw new Error("broken"); } },
      { name: "healthy", register() { app.events.set("healthy", async () => {}); } },
    ];
    const loaded = await registerModulesSafely(app, ctx, modules, ctx.log);
    expect(loaded).toEqual(["healthy"]);
    expect(app.events.has("healthy")).toBe(true);
    expect(ctx.log.events.some((event) => event.event === "module_load_failed")).toBe(true);
  });

  test("Docs model calls count the desk or chat asker in the shared user limiter", async () => {
    const config = loadConfig({
      SLACK_BOT_TOKEN: "xoxb-test", SLACK_SIGNING_SECRET: "0123456789abcdef0123456789abcdef",
      SITE_BASE_URL: "https://site.test", SERVICE_KEY_SLACK_BOT: "s".repeat(40), SAFEGUARD_LEAD_SLACK_IDS: "U0000000005",
      AI_USER_REQUESTS_PER_HOUR: "1",
    });
    const log = fakeCtx().log;
    const gate = createProductionModelGate({ config, log, now: () => 1, caller: async () => ({ text: "answer", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }) });
    const request = { lane: "docs" as const, userId: "U0000000004", channelId: "C0000000001", system: "grounded", prompt: "question", maxTokens: 10 };
    expect(await gate.call(request)).toMatchObject({ ok: true });
    expect(await gate.call(request)).toEqual({ ok: false, reason: "user_limit" });
    expect(await gate.call({ ...request, userId: "U0000000006" })).toMatchObject({ ok: true });
  });

});
