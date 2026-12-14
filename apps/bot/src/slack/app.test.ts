import { describe, expect, test } from "bun:test";
import { fakeConfig, fakeLog } from "../modules/_testkit";
import { createSlackApp } from "./app";

// The Slack client's own defaults are no request timeout and ten retries over about thirty minutes, which can stall the outbox
// poller silently and can post a message twice after a network error. The bot sets a timeout, turns those retries off and has
// rate limits raised as errors, so its own paced retry (createCall) and the outbox backoff decide what is tried again.
describe("createSlackApp client options", () => {
  test("every Slack call has a timeout, no hidden retries, and rate limits reach the bot's own retry", () => {
    const app = createSlackApp(fakeConfig(), { log: fakeLog() });
    const client = app.client as unknown as {
      retryConfig: { retries: number };
      rejectRateLimitedCalls: boolean;
      axios: { defaults: { timeout?: number } };
    };
    expect(client.axios.defaults.timeout).toBe(10_000);
    expect(client.retryConfig.retries).toBe(0);
    expect(client.rejectRateLimitedCalls).toBe(true);
  });
});
