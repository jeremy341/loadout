import { describe, expect, test } from "bun:test";
import { healthResponse } from "./health";

describe("the health route", () => {
  test("GET /health answers ok", async () => {
    const res = healthResponse(new Request("http://bot.local/health"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("Slack's old events path and anything else are not served", () => {
    expect(healthResponse(new Request("http://bot.local/slack/events", { method: "POST" })).status).toBe(404);
    expect(healthResponse(new Request("http://bot.local/")).status).toBe(404);
    expect(healthResponse(new Request("http://bot.local/health", { method: "POST" })).status).toBe(404);
  });
});
