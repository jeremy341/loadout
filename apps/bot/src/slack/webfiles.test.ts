import { describe, expect, test } from "bun:test";
import { fakeLog } from "../modules/_testkit";
import { createSlackWeb, type SlackClient } from "./app";
import { escapeText } from "./egress";

// A Slack client with only the methods these tests touch. Each one answers from the script it is given.
function web(script: { info?: () => Promise<unknown>; upload?: () => Promise<unknown>; remove?: () => Promise<unknown> }) {
  const calls: { op: string; args: unknown }[] = [];
  const client = {
    users: {
      info: async (args: unknown) => {
        calls.push({ op: "users.info", args });
        return script.info ? script.info() : { ok: true, user: {} };
      },
    },
    files: {
      uploadV2: async (args: unknown) => {
        calls.push({ op: "files.uploadV2", args });
        return script.upload ? script.upload() : { ok: true, files: [] };
      },
      delete: async (args: unknown) => {
        calls.push({ op: "files.delete", args });
        return script.remove ? script.remove() : { ok: true };
      },
    },
  } as unknown as SlackClient;
  return { slack: createSlackWeb(client, { log: fakeLog(), now: () => 0, sleep: async () => undefined }), calls };
}

const platformError = (error: string) => Object.assign(new Error(error), { code: "slack_webapi_platform_error", data: { error } });

describe("SlackWeb.member", () => {
  test("reads the profile a pixel avatar needs, preferring the 512 picture", async () => {
    const { slack } = web({
      info: async () => ({
        ok: true,
        user: { team_id: "T0000000001", profile: { display_name: "Ada", is_custom_image: true, image_512: "https://avatars.slack-edge.com/a_512.png", image_192: "x" } },
      }),
    });
    expect(await slack.member("U0000000001")).toEqual({
      ok: true,
      value: { name: "Ada", bot: false, deleted: false, guest: false, teamId: "T0000000001", avatarUrl: "https://avatars.slack-edge.com/a_512.png" },
    });
  });

  test("a bot, a deactivated account, a guest or a stranger is marked as such", async () => {
    const bot = await web({ info: async () => ({ ok: true, user: { is_bot: true, team_id: "T1" } }) }).slack.member("U1");
    expect(bot).toMatchObject({ value: { bot: true } });
    const gone = await web({ info: async () => ({ ok: true, user: { deleted: true, team_id: "T1" } }) }).slack.member("U1");
    expect(gone).toMatchObject({ value: { deleted: true } });
    const guest = await web({ info: async () => ({ ok: true, user: { is_ultra_restricted: true, team_id: "T1" } }) }).slack.member("U1");
    expect(guest).toMatchObject({ value: { guest: true } });
    const stranger = await web({ info: async () => ({ ok: true, user: { is_stranger: true, team_id: "T1" } }) }).slack.member("U1");
    expect(stranger).toMatchObject({ value: { guest: true } });
  });

  test("a default avatar, with no uploaded picture, gives no picture to pixelate", async () => {
    const fallback = "https://secure.gravatar.com/avatar/x.jpg?s=512&d=default";
    const { slack } = web({ info: async () => ({ ok: true, user: { team_id: "T1", profile: { is_custom_image: false, image_512: fallback } } }) });
    expect(await slack.member("U1")).toMatchObject({ value: { avatarUrl: "" } });
    const unflagged = web({ info: async () => ({ ok: true, user: { team_id: "T1", profile: { image_512: fallback } } }) });
    expect(await unflagged.slack.member("U1")).toMatchObject({ value: { avatarUrl: "" } });
  });

  test("a missing team id or picture is empty, never a guess", async () => {
    const { slack } = web({ info: async () => ({ ok: true, user: { profile: {} } }) });
    expect(await slack.member("U1")).toEqual({
      ok: true,
      value: { name: "", bot: false, deleted: false, guest: false, teamId: "", avatarUrl: "" },
    });
  });

  test("a lookup Slack refuses is returned as a failure", async () => {
    expect(await web({ info: async () => { throw platformError("user_not_found"); } }).slack.member("U1")).toEqual({
      ok: false,
      code: "user_not_found",
      final: true,
    });
  });
});

describe("SlackWeb.uploadFile", () => {
  test("uploads to the channel with the comment and returns the file id", async () => {
    const { slack, calls } = web({
      upload: async () => ({ ok: true, files: [{ ok: true, files: [{ id: "F0000000PIX1", name: "pixel-avatar.png" }] }] }),
    });
    const sent = await slack.uploadFile({ channel: "C0000000AVA1", file: new Uint8Array([137, 80]), filename: "pixel-avatar.png", comment: escapeText("Pixel avatar") });
    expect(sent).toEqual({ ok: true, value: { fileId: "F0000000PIX1" } });
    expect(calls[0]?.op).toBe("files.uploadV2");
    expect(calls[0]?.args).toMatchObject({ channel_id: "C0000000AVA1", filename: "pixel-avatar.png", initial_comment: "Pixel avatar" });
  });

  test("an upload with no file id in the answer is a failure, not a fake success", async () => {
    const { slack } = web({ upload: async () => ({ ok: true, files: [] }) });
    expect(await slack.uploadFile({ channel: "C1", file: new Uint8Array(1), filename: "a.png", comment: escapeText("x") })).toEqual({
      ok: false,
      code: "no_file_id",
      final: false,
    });
  });

  test("Slack's refusal is returned as a failure with its code", async () => {
    const { slack } = web({ upload: async () => { throw platformError("not_in_channel"); } });
    expect(await slack.uploadFile({ channel: "C1", file: new Uint8Array(1), filename: "a.png", comment: escapeText("x") })).toEqual({
      ok: false,
      code: "not_in_channel",
      final: false,
    });
  });
});

describe("SlackWeb.deleteFile", () => {
  test("deletes the file by its id", async () => {
    const { slack, calls } = web({});
    expect(await slack.deleteFile("F0000000PIX1")).toEqual({ ok: true, value: null });
    expect(calls).toEqual([{ op: "files.delete", args: { file: "F0000000PIX1" } }]);
  });

  test("a file id of the wrong shape is refused before Slack is called", async () => {
    const { slack, calls } = web({});
    expect(await slack.deleteFile("not-a-file")).toEqual({ ok: false, code: "invalid_file_id", final: false });
    expect(calls).toHaveLength(0);
  });

  test("a file Slack no longer has is returned as a failure", async () => {
    const { slack } = web({ remove: async () => { throw platformError("file_not_found"); } });
    expect(await slack.deleteFile("F0000000PIX1")).toEqual({ ok: false, code: "file_not_found", final: false });
  });
});

describe("SlackWeb.permalink", () => {
  function linker(answer: () => Promise<unknown>) {
    const client = { chat: { getPermalink: async () => answer() } } as unknown as SlackClient;
    return createSlackWeb(client, { log: fakeLog(), now: () => 0, sleep: async () => undefined });
  }

  test("gives the message's link", async () => {
    expect(await linker(async () => ({ ok: true, permalink: "https://ws.slack.com/archives/C1/p1" })).permalink("C1", "1.1"))
      .toEqual({ ok: true, value: "https://ws.slack.com/archives/C1/p1" });
  });

  test("a reply with no link, or a refusal, is a failure", async () => {
    expect(await linker(async () => ({ ok: true })).permalink("C1", "1.1")).toMatchObject({ ok: false, code: "no_permalink" });
    expect(await linker(async () => { throw platformError("message_not_found"); }).permalink("C1", "1.1"))
      .toMatchObject({ ok: false, code: "message_not_found" });
  });
});
