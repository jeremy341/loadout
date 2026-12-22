import { describe, expect, test } from "bun:test";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import type { MemberProfile, SlackWeb } from "../../slack/app";
import { fakeConfig, fakeLog, fakeSite, HELPER_ID } from "../_testkit";
import { createAvatarCommand, DELETE_ACTION, isMakeable, type AvatarArgs, type AvatarDeps } from "./command";

const CHANNEL = "C0000000AVA1";
const TEAM = "T0000000001";
const ADA = "U0000000ADA1";
const BEA = "U0000000BEA1";
const FILE = "F0000000PIX1";
const NOW = new Date("2026-12-07T12:00:00.000Z");
const PICTURE_URL = "https://avatars.slack-edge.com/2026-12-01/target_512.png";

const profile = (over: Partial<MemberProfile> = {}): MemberProfile => ({
  name: "Target",
  bot: false,
  deleted: false,
  guest: false,
  teamId: TEAM,
  avatarUrl: PICTURE_URL,
  ...over,
});

function pngBytes(width = 40, height = 30): Uint8Array {
  const image = new PNG({ width, height });
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = i % 256;
    image.data[i + 1] = 90;
    image.data[i + 2] = 200;
    image.data[i + 3] = 255;
  }
  return new Uint8Array(PNG.sync.write(image));
}

type Setup = {
  member?: (id: string) => { ok: true; value: MemberProfile } | { ok: false; code: string; final: boolean };
  upload?: { ok: true; value: { fileId: string } } | { ok: false; code: string; final: boolean };
  remove?: { ok: true; value: null } | { ok: false; code: string; final: boolean };
  picture?: () => Response;
  helpers?: string[];
  channels?: string[];
};

// Builds the command over fakes: Slack's web, a fake download, and a site that records audit lines.
function setup(opts: Setup = {}) {
  const uploads: { channel: string; file: Uint8Array; filename: string; comment: string }[] = [];
  const ephemerals: { channel: string; user: string; text: string; blocks?: unknown }[] = [];
  const removed: string[] = [];
  const replies: string[] = [];
  const site = fakeSite();
  const helpers = new Set([HELPER_ID, ...(opts.helpers ?? [])]);
  const web = {
    member: async (id: string) => (opts.member ? opts.member(id) : { ok: true as const, value: profile() }),
    uploadFile: async (args: { channel: string; file: Uint8Array; filename: string; comment: { toString(): string } }) => {
      uploads.push({ channel: args.channel, file: args.file, filename: args.filename, comment: String(args.comment) });
      return opts.upload ?? { ok: true as const, value: { fileId: FILE } };
    },
    deleteFile: async (fileId: string) => {
      removed.push(fileId);
      return opts.remove ?? { ok: true as const, value: null };
    },
    ephemeral: async (args: { channel: string; user: string; text: { toString(): string }; blocks?: unknown }) => {
      ephemerals.push({ channel: args.channel, user: args.user, text: String(args.text), blocks: args.blocks });
      return { ok: true as const, value: null };
    },
  };
  const picture = opts.picture ?? (() => new Response(pngBytes(), { status: 200 }));
  const fetchFake = (async () => picture()) as unknown as typeof fetch;
  const deps: AvatarDeps = {
    web: web as unknown as AvatarDeps["web"],
    site,
    log: fakeLog(),
    fetch: fetchFake,
    isHelper: async (id: string) => helpers.has(id),
  };
  const command = createAvatarCommand(deps);
  const ctx = { config: fakeConfig({ avatarChannelIds: opts.channels ?? [CHANNEL] }), now: () => NOW };
  const reply: AvatarArgs["reply"] = async (message) => {
    replies.push(String(message.text));
    return true;
  };
  const ask = (user: string, text = "", channel = CHANNEL) =>
    command.handle({ command: { text, user_id: user, channel_id: channel, team_id: TEAM }, reply, ctx: ctx as unknown as AvatarArgs["ctx"] });
  const press = (who: string, fileId: string, channel = CHANNEL) =>
    command.onDelete({ user: { id: who }, channel: { id: channel } }, { value: fileId });
  return { command, ask, press, uploads, ephemerals, removed, replies, site };
}

describe("isMakeable", () => {
  test("only a person on the requester's team, who is not a bot, a deactivated account or a guest", () => {
    expect(isMakeable(profile(), TEAM)).toBe(true);
    expect(isMakeable(profile({ bot: true }), TEAM)).toBe(false);
    expect(isMakeable(profile({ deleted: true }), TEAM)).toBe(false);
    expect(isMakeable(profile({ guest: true }), TEAM)).toBe(false);
    expect(isMakeable(profile({ teamId: "T0000000OTHER" }), TEAM)).toBe(false);
    expect(isMakeable(profile({ teamId: "" }), TEAM)).toBe(false);
    expect(isMakeable(profile(), "")).toBe(false);
  });
});

describe("/loadout-pixelavatar", () => {
  test("is off when no channel is listed", async () => {
    const t = setup({ channels: [] });
    await t.ask(ADA);
    expect(t.replies).toEqual(["The pixel avatar command is off."]);
    expect(t.uploads).toHaveLength(0);
  });

  test("is refused in a channel that is not listed", async () => {
    const t = setup();
    await t.ask(ADA, "", "C0000000OTHER");
    expect(t.replies).toEqual(["The pixel avatar command is not on in this channel."]);
    expect(t.uploads).toHaveLength(0);
  });

  test("a bad request gets the usage line, and does not use up the minute", async () => {
    const t = setup();
    await t.ask(ADA, "@ada");
    await t.ask(ADA, "99");
    expect(t.replies[0]).toContain("/loadout-pixelavatar");
    expect(t.replies[1]).toContain("from 2 to 64");
    await t.ask(ADA);
    expect(t.uploads).toHaveLength(1);
  });

  test("posts a pixel copy of the requester's avatar and sends the requester the delete note", async () => {
    const t = setup();
    await t.ask(ADA, "12");
    expect(t.replies).toEqual([]);
    expect(t.uploads).toHaveLength(1);
    const upload = t.uploads[0];
    expect(upload?.channel).toBe(CHANNEL);
    expect(upload?.filename).toBe("pixel-avatar.png");
    expect(upload?.comment).toBe("Pixel avatar");
    const decoded = PNG.sync.read(Buffer.from(upload?.file ?? new Uint8Array()));
    expect(decoded.width).toBe(12 * Math.floor(512 / 12));
    const note = t.ephemerals[0];
    expect(note?.user).toBe(ADA);
    expect(JSON.stringify(note?.blocks)).toContain(DELETE_ACTION);
    expect(JSON.stringify(note?.blocks)).toContain(FILE);
  });

  test("only the requester's own profile is looked up", async () => {
    const asked: string[] = [];
    const t = setup({ member: (id) => (asked.push(id), { ok: true, value: profile() }) });
    await t.ask(ADA);
    expect(asked).toEqual([ADA]);
  });

  test("a mentioned member's picture is used, and they can delete it too", async () => {
    const asked: string[] = [];
    const t = setup({ member: (id) => (asked.push(id), { ok: true, value: profile() }) });
    await t.ask(ADA, `<@${BEA}> 12`);
    expect(asked).toEqual([BEA]);
    expect(t.uploads).toHaveLength(1);
    await t.press(BEA, FILE);
    expect(t.removed).toEqual([FILE]);
  });

  test("a typed name that is not a mention gets the usage line, with no lookup and no picture", async () => {
    const asked: string[] = [];
    const t = setup({ member: (id) => (asked.push(id), { ok: true, value: profile() }) });
    for (const text of ["@bea", "@bea 12"]) await t.ask(ADA, text);
    expect(t.replies).toHaveLength(2);
    for (const reply of t.replies) expect(reply).toContain("/loadout-pixelavatar [@member] [size]");
    expect(asked).toEqual([]);
    expect(t.uploads).toHaveLength(0);
  });

  test("the public comment carries no name or mention from the member's profile", async () => {
    const t = setup({ member: () => ({ ok: true, value: profile({ name: "Ada <!channel>" }) }) });
    await t.ask(ADA);
    expect(t.uploads[0]?.comment).not.toContain("channel");
    expect(t.uploads[0]?.comment).not.toContain("<@");
  });

  test("refuses bots, deactivated accounts, guests and other teams, and never uploads for them", async () => {
    const bad: Partial<MemberProfile>[] = [{ bot: true }, { deleted: true }, { guest: true }, { teamId: "T0000000OTHER" }];
    for (const over of bad) {
      const t = setup({ member: () => ({ ok: true, value: profile(over) }) });
      await t.ask(ADA);
      expect(t.replies).toEqual(["I can only make a pixel avatar for a current member of this workspace."]);
      expect(t.uploads).toHaveLength(0);
    }
  });

  test("a member who cannot be found, and a member with no picture, get a private reason", async () => {
    const missing = setup({ member: () => ({ ok: false, code: "user_not_found", final: true }) });
    await missing.ask(ADA);
    expect(missing.replies).toEqual(["I could not find that profile."]);
    const nopic = setup({ member: () => ({ ok: true, value: profile({ avatarUrl: "" }) }) });
    await nopic.ask(ADA);
    expect(nopic.replies).toEqual(["That profile has no profile picture."]);
  });

  test("a picture over the header limit is refused before it is decoded", async () => {
    const t = setup({ picture: () => new Response(pngBytes(5000, 10), { status: 200 }) });
    await t.ask(ADA);
    expect(t.replies[0]).toContain("over 4096 pixels a side");
    expect(t.uploads).toHaveLength(0);
  });

  test("a JPEG picture is read and posted as a PNG", async () => {
    const data = new Uint8Array(48 * 36 * 4).fill(140);
    const jpegBytes = jpeg.encode({ width: 48, height: 36, data }, 85).data;
    const t = setup({ picture: () => new Response(jpegBytes, { status: 200 }) });
    await t.ask(ADA, "4");
    expect(t.uploads).toHaveLength(1);
    const decoded = PNG.sync.read(Buffer.from(t.uploads[0]?.file ?? new Uint8Array()));
    expect(decoded.width).toBe(4 * Math.floor(512 / 4));
  });

  test("a file that is not PNG or JPEG is refused", async () => {
    const t = setup({ picture: () => new Response(new TextEncoder().encode("GIF89a-not-a-picture"), { status: 200 }) });
    await t.ask(ADA);
    expect(t.replies).toEqual(["I can only read PNG and JPEG pictures."]);
  });

  test("a picture that is not on a Slack host is refused as a permanent reason, not a retry", async () => {
    const t = setup({ member: () => ({ ok: true, value: profile({ avatarUrl: "https://evil.example.test/x.png" }) }) });
    await t.ask(ADA);
    expect(t.replies).toEqual(["That picture is not one Slack hosts, so I cannot make a pixel avatar from it."]);
    expect(t.uploads).toHaveLength(0);
  });

  test("a picture over 5 MB is refused, and a failed download says so", async () => {
    const big = setup({ picture: () => new Response(new Uint8Array(5 * 1024 * 1024 + 1), { status: 200 }) });
    await big.ask(ADA);
    expect(big.replies[0]).toContain("over 5 MB");
    const failed = setup({ picture: () => new Response("gone", { status: 500 }) });
    await failed.ask(ADA);
    expect(failed.replies).toEqual(["I could not download that picture. Try again later."]);
  });

  test("a missing files:write permission is named in the private reply", async () => {
    const t = setup({ upload: { ok: false, code: "missing_scope", final: false } });
    await t.ask(ADA);
    expect(t.replies[0]).toContain("files:write");
  });

  test("a channel the bot is not in gets an invite message", async () => {
    const t = setup({ upload: { ok: false, code: "not_in_channel", final: false } });
    await t.ask(ADA);
    expect(t.replies[0]).toContain("Invite me");
    expect(t.ephemerals).toHaveLength(0);
  });

  test("a person gets one picture a minute, and another person is not held up", async () => {
    const t = setup();
    await t.ask(ADA);
    await t.ask(ADA);
    expect(t.replies).toEqual(["Wait a minute before making another pixel avatar."]);
    await t.ask(BEA);
    expect(t.uploads).toHaveLength(2);
  });
});

describe("the delete control", () => {
  test("the requester can delete their own picture", async () => {
    const t = setup();
    await t.ask(ADA);
    await t.press(ADA, FILE);
    expect(t.removed).toEqual([FILE]);
    expect(t.ephemerals.at(-1)?.text).toBe("Deleted.");
    expect(t.site.audits).toEqual([]);
  });

  test("another person who is not a helper is refused, and nothing is deleted", async () => {
    const t = setup();
    await t.ask(ADA);
    await t.press(BEA, FILE);
    expect(t.removed).toHaveLength(0);
    expect(t.ephemerals.at(-1)?.text).toBe("Only the person who made this picture, the member it shows, or a helper can delete it.");
  });

  test("a helper can delete someone else's picture, and that is audited", async () => {
    const t = setup();
    await t.ask(ADA);
    await t.press(HELPER_ID, FILE);
    expect(t.removed).toEqual([FILE]);
    expect(t.site.audits).toEqual([expect.objectContaining({ action: "bot_message_deleted", actorSlackId: HELPER_ID, result: "ok" })]);
  });

  test("after a restart nobody who made the picture is remembered, so only a helper can delete it", async () => {
    const before = setup();
    await before.ask(ADA);
    const after = setup();
    await after.press(ADA, FILE);
    expect(after.removed).toHaveLength(0);
    await after.press(HELPER_ID, FILE);
    expect(after.removed).toEqual([FILE]);
  });

  test("a picture that is already gone is reported, and the memory forgets it", async () => {
    const t = setup({ remove: { ok: false, code: "file_not_found", final: true } });
    await t.ask(ADA);
    await t.press(ADA, FILE);
    expect(t.ephemerals.at(-1)?.text).toBe("That picture is already gone.");
    expect(t.site.audits).toEqual([]);
  });

  test("a failed delete by a helper is audited as an error, with the Slack code", async () => {
    const t = setup({ remove: { ok: false, code: "missing_scope", final: false } });
    await t.ask(ADA);
    await t.press(HELPER_ID, FILE);
    expect(t.site.audits).toEqual([expect.objectContaining({ result: "error", reason: "missing_scope" })]);
    expect(t.ephemerals.at(-1)?.text).toBe("I could not delete the picture. Try again in a moment.");
  });

  test("a press that carries its channel only in the container still gets its note", async () => {
    const t = setup();
    await t.ask(ADA);
    await t.command.onDelete({ user: { id: ADA }, container: { channel_id: CHANNEL } }, { value: FILE });
    expect(t.removed).toEqual([FILE]);
    expect(t.ephemerals.at(-1)).toMatchObject({ channel: CHANNEL, user: ADA, text: "Deleted." });
  });

  test("a press with no user or no file id is ignored", async () => {
    const t = setup();
    await t.command.onDelete({}, { value: FILE });
    await t.command.onDelete({ user: { id: HELPER_ID } }, { value: 42 });
    expect(t.removed).toHaveLength(0);
    expect(t.ephemerals).toHaveLength(0);
  });
});
