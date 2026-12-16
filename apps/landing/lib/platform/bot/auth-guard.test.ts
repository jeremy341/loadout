import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realLimits from "../rate-limit-db";

// botGuard checks the bot key before it writes any rate-limit row: a request with a wrong or missing key costs no database write,
// and cannot use up the per-address bucket that the bot's own calls may share.
const counted: string[] = [];
mock.module("../rate-limit-db", () => ({
  ...realLimits,
  checkLimit: async ({ key }: { key: string }) => {
    counted.push(key);
    return { ok: true, limit: 10, remaining: 9, resetAt: new Date() };
  },
}));
const { botGuard } = await import("./auth");

afterAll(() => {
  mock.module("../rate-limit-db", () => realLimits);
  mock.restore();
});

const KEY = "k".repeat(40);
const env = { SERVICE_KEY_SLACK_BOT: KEY };
const deps = { env, audit: async () => undefined };
const request = (key?: string) =>
  new Request("https://loadout.test/api/internal/bot/tickets", { headers: key ? { "x-loadout-service-key": key } : {} });

describe("botGuard", () => {
  beforeEach(() => {
    counted.length = 0;
  });

  test("a missing or wrong key is refused before any rate-limit write", async () => {
    expect((await botGuard(request(), "tickets", deps)).denied?.status).toBe(401);
    expect((await botGuard(request("w".repeat(40)), "tickets", deps)).denied?.status).toBe(401);
    expect(counted).toEqual([]);
  });

  test("the bot's key passes, then the address and route limits are counted", async () => {
    const { denied } = await botGuard(request(KEY), "tickets", deps);
    expect(denied).toBeNull();
    expect(counted).toHaveLength(2);
    expect(counted[0]).toStartWith("bot-ip:");
    expect(counted[1]).toBe("bot:tickets:minute");
  });
});
