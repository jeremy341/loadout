import { describe, expect, test } from "bun:test";
import { fakeLog } from "../modules/_testkit";
import { createSlackWeb, type SlackClient } from "./app";

// A Slack client with only the methods these tests touch. Each one answers from the script below.
function web(script: { join?: () => Promise<unknown>; info?: () => Promise<unknown> }) {
  const client = {
    conversations: { join: script.join ?? (async () => ({ ok: true })) },
    users: { info: script.info ?? (async () => ({ ok: true, user: {} })) },
  } as unknown as SlackClient;
  return createSlackWeb(client, { log: fakeLog(), now: () => 0, sleep: async () => undefined });
}

const platformError = (error: string) => Object.assign(new Error(error), { code: "slack_webapi_platform_error", data: { error } });

describe("SlackWeb.join", () => {
  test("joins the channel it is given", async () => {
    const seen: unknown[] = [];
    const slack = web({ join: async () => void seen.push(true) });
    expect(await slack.join("C0000000LOG")).toEqual({ ok: true, value: null });
    expect(seen).toHaveLength(1);
  });

  test("already being in the channel counts as joined", async () => {
    expect(await web({ join: async () => { throw platformError("already_in_channel"); } }).join("C0000000LOG")).toEqual({ ok: true, value: null });
  });

  test("any other refusal is returned as a failure, never thrown", async () => {
    expect(await web({ join: async () => { throw platformError("channel_not_found"); } }).join("C0000000LOG")).toEqual({
      ok: false,
      code: "channel_not_found",
      final: true,
    });
  });
});

describe("SlackWeb.userInfo", () => {
  test("reads the display name and says whether the account is a bot", async () => {
    const slack = web({ info: async () => ({ ok: true, user: { is_bot: false, profile: { display_name: "Ada" }, real_name: "Ada Lovelace" } }) });
    expect(await slack.userInfo("U0000000001")).toEqual({ ok: true, value: { bot: false, name: "Ada" } });
  });

  test("falls back to the real name when there is no display name", async () => {
    const slack = web({ info: async () => ({ ok: true, user: { profile: { display_name: "" }, real_name: "Ada Lovelace" } }) });
    expect(await slack.userInfo("U0000000001")).toEqual({ ok: true, value: { bot: false, name: "Ada Lovelace" } });
  });

  test("bot accounts and workspace app accounts are both marked as bots", async () => {
    expect(await web({ info: async () => ({ ok: true, user: { is_bot: true } }) }).userInfo("U0000000002")).toMatchObject({ value: { bot: true } });
    expect(await web({ info: async () => ({ ok: true, user: { is_app_user: true } }) }).userInfo("U0000000003")).toMatchObject({ value: { bot: true } });
  });

  test("a lookup that Slack refuses is returned as a failure", async () => {
    expect(await web({ info: async () => { throw platformError("user_not_found"); } }).userInfo("U0000000004")).toEqual({
      ok: false,
      code: "user_not_found",
      final: true,
    });
  });
});
