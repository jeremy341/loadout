import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { App } from "@slack/bolt";
import { healthResponse, SLACK_OUTAGE_MS, trackSlack } from "./health";
import { fakeConfig } from "./modules/_testkit";
import { slackAppOptions, slackSocket } from "./slack/app";

const NOW = 1_800_000_000_000;
const ask = async (path: string, downSince: number | null, method = "GET") => {
  const res = healthResponse(new Request(`http://bot.local${path}`, { method }), downSince, NOW);
  return { status: res.status, body: res.status === 404 ? null : await res.json() };
};

describe("the health routes", () => {
  test("a connected bot is healthy and ready", async () => {
    const connected = { status: 200, body: { ok: true, slack: "connected" } };
    expect(await ask("/health", null)).toEqual(connected);
    expect(await ask("/ready", null)).toEqual(connected);
  });

  test("a short reconnect makes it not ready, and does not ask for a restart", async () => {
    expect(await ask("/health", NOW - SLACK_OUTAGE_MS + 1)).toEqual({ status: 200, body: { ok: true, slack: "reconnecting" } });
    expect(await ask("/ready", NOW - 1)).toEqual({ status: 503, body: { ok: false, slack: "reconnecting" } });
  });

  test("a long outage fails both", async () => {
    const down = { status: 503, body: { ok: false, slack: "disconnected" } };
    expect(await ask("/health", NOW - SLACK_OUTAGE_MS)).toEqual(down);
    expect(await ask("/ready", NOW - SLACK_OUTAGE_MS)).toEqual(down);
  });

  test("Slack's old events path and anything else are not served", async () => {
    expect((await ask("/slack/events", null, "POST")).status).toBe(404);
    expect((await ask("/", null)).status).toBe(404);
    expect((await ask("/health", null, "POST")).status).toBe(404);
  });
});

describe("following the Slack socket", () => {
  test("is down until Slack says hello, and from the first moment the socket closes", () => {
    let time = 100;
    // A plain emitter: the real client would try to reconnect to Slack on "close".
    const events = new EventEmitter();
    const link = trackSlack(events, () => time);
    expect(link.downSince()).toBe(100);
    events.emit("connected");
    expect(link.downSince()).toBeNull();
    time = 200;
    events.emit("close");
    time = 300;
    // The retries that follow do not restart the clock.
    events.emit("reconnecting");
    events.emit("connecting");
    expect(link.downSince()).toBe(200);
    events.emit("connected");
    expect(link.downSince()).toBeNull();
  });

  // The app is built as in production, except that nothing is verified with Slack and nothing is connected.
  test("finds the Socket Mode client inside the Bolt app", () => {
    const client = slackSocket(new App({ ...slackAppOptions(fakeConfig()), tokenVerificationEnabled: false }));
    expect(client.constructor.name).toBe("SocketModeClient");
    expect(typeof client.on).toBe("function");
  });
});
