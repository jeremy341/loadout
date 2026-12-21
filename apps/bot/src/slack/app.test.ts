import { describe, expect, test } from "bun:test";
import { webApi } from "@slack/bolt";
import { fakeConfig } from "../modules/_testkit";
import { slackAppOptions } from "./app";

// The Slack client's own defaults are no request timeout and ten retries over about thirty minutes, which can stall the outbox
// poller silently and can post a message twice after a network error. The bot sets a timeout, turns those retries off and has
// rate limits raised as errors, so its own paced retry (createCall) and the outbox backoff decide what is tried again.
// No app is constructed here: a Bolt app with a token calls Slack's auth.test.
describe("Slack app options", () => {
  test("the app connects over Socket Mode with the app-level token and needs no signing secret or request URL", () => {
    const options = slackAppOptions(fakeConfig({ slackAppToken: "xapp-1-test" }));
    expect(options.socketMode).toBe(true);
    expect(options.appToken).toBe("xapp-1-test");
    expect(options.signingSecret).toBeUndefined();
    expect((options as { endpoints?: unknown }).endpoints).toBeUndefined();
  });
});

describe("Slack client options", () => {
  test("every Slack call has a timeout, no hidden retries, and rate limits reach the bot's own retry", () => {
    const options = slackAppOptions(fakeConfig());
    const client = new webApi.WebClient(undefined, options.clientOptions) as unknown as {
      retryConfig: { retries: number };
      rejectRateLimitedCalls: boolean;
      axios: { defaults: { timeout?: number } };
    };
    expect(client.axios.defaults.timeout).toBe(10_000);
    expect(client.retryConfig.retries).toBe(0);
    expect(client.rejectRateLimitedCalls).toBe(true);
  });
});
