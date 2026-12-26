// Bolt app and the shared Slack helper.
// API:
//   createSlackApp(config, { log }) -> App over Socket Mode: Bolt opens an outbound WebSocket to Slack with the app-level token, so
//     events, interactivity and slash commands need no public address or request URL. Drops repeated event ids; logs handler errors
//     as one line.
//   slackSocket(app) -> the app's Socket Mode client, whose lifecycle events the health routes follow.
//   getSlackWeb(client, log) -> SlackWeb, one shared instance per client so every module shares the limiter.
//     Every call goes through a 1 message per second limiter per channel and retries rate limits up to 3 times.
//     Failures come back as { ok: false, code, final } (see pure.ts), never as thrown errors.
import { App, LogLevel, type AppOptions, type SocketModeReceiver } from "@slack/bolt";
import type { Config, Logger } from "../types";
import type { SafeText } from "./egress";
import { createRateLimiter, createSeenSet, describeSlackError, retryDelayMs, toFailure, type Failure } from "./pure";

export type SlackClient = App["client"];
type PostArgs = Parameters<SlackClient["chat"]["postMessage"]>[0];
// Blocks exist only on the union member of postMessage args that declares them, hence the Extract.
export type SlackBlock = NonNullable<Extract<PostArgs, { blocks: unknown }>["blocks"]>[number];
export type SlackModal = Parameters<SlackClient["views"]["open"]>[0]["view"];

export type Result<T> = { ok: true; value: T } | Failure;

// What the bot needs of a Slack user: whether the account is a bot (or a workspace app account), and a name to show.
export type UserInfo = { bot: boolean; name: string };

// What the avatar command needs of a Slack user. Missing fields count as the less trusted value: no team id means no match,
// and no picture means no avatar. guest covers restricted accounts and Slack Connect strangers.
export type MemberProfile = { name: string; bot: boolean; deleted: boolean; guest: boolean; teamId: string; avatarUrl: string };

// Slack file ids: F, then 8 to 20 capitals or digits.
const FILE_ID = /^F[A-Z0-9]{8,20}$/;

export type SlackWeb = {
  // Posts as the bot and returns the timestamp, or null when Slack refused (already logged).
  say(args: { channel: string; text: SafeText; threadTs?: string }): Promise<{ ts: string } | null>;
  post(args: { channel: string; text: SafeText; threadTs?: string; blocks?: SlackBlock[] }): Promise<Result<{ ts: string }>>;
  update(args: { channel: string; ts: string; text: SafeText; blocks?: SlackBlock[] }): Promise<Result<{ ts: string }>>;
  remove(channel: string, ts: string): Promise<Result<null>>;
  // The https link to one message (chat.getPermalink).
  permalink(channel: string, ts: string): Promise<Result<string>>;
  react(channel: string, ts: string, name: string): Promise<Result<null>>;
  unreact(channel: string, ts: string, name: string): Promise<Result<null>>;
  ephemeral(args: { channel: string; user: string; text: SafeText; blocks?: SlackBlock[]; threadTs?: string }): Promise<Result<null>>;
  openModal(triggerId: string, view: SlackModal): Promise<Result<null>>;
  dm(slackId: string, text: SafeText): Promise<{ ok: true } | Failure>;
  // Joins a public channel. Already being in it counts as joined.
  join(channel: string): Promise<Result<null>>;
  // Invites one person to a channel (conversations.invite). Already being in it counts as invited.
  invite(channel: string, slackId: string): Promise<Result<null>>;
  userInfo(slackId: string): Promise<Result<UserInfo>>;
  member(slackId: string): Promise<Result<MemberProfile>>;
  // Uploads a picture to a channel as the bot, with a fixed comment, and returns the file id.
  uploadFile(args: { channel: string; file: Uint8Array; filename: string; comment: SafeText }): Promise<Result<{ fileId: string }>>;
  deleteFile(fileId: string): Promise<Result<null>>;
};

export type SlackWebDeps = { log: Logger; now?: () => number; sleep?: (ms: number) => Promise<void> };

const MAX_ATTEMPTS = 3;

type Call = <T>(op: string, key: string, fn: () => Promise<T>) => Promise<Result<T>>;

// One Slack method call: paced per key, retried while rate limited, and a failure returned rather than thrown.
function createCall(deps: SlackWebDeps): Call {
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const limiter = createRateLimiter({ intervalMs: 1000, now, sleep });

  return async function call<T>(op: string, key: string, fn: () => Promise<T>): Promise<Result<T>> {
    for (let attempt = 0; ; attempt++) {
      await limiter.acquire(key);
      try {
        return { ok: true, value: await fn() };
      } catch (err) {
        const described = describeSlackError(err);
        if (described.code === "ratelimited" && attempt + 1 < MAX_ATTEMPTS) {
          await sleep(retryDelayMs(attempt, described.retryAfterSec));
          continue;
        }
        deps.log.warn("slack_call_failed", { op, code: described.code });
        return toFailure(described.code);
      }
    }
  };
}

// For methods whose caller needs only success or failure.
function asVoid(result: Result<unknown>): Result<null> {
  return result.ok ? { ok: true, value: null } : result;
}

function messageMethods(client: SlackClient, call: Call): Pick<SlackWeb, "say" | "post" | "update" | "remove" | "permalink" | "ephemeral"> {
  const post: SlackWeb["post"] = async (args) => {
    const r = await call("chat.postMessage", args.channel, () =>
      client.chat.postMessage({
        channel: args.channel,
        text: args.text,
        thread_ts: args.threadTs,
        blocks: args.blocks,
        unfurl_links: false,
        unfurl_media: false,
      }),
    );
    return r.ok ? { ok: true, value: { ts: r.value.ts ?? "" } } : r;
  };

  return {
    async say(args) {
      const r = await post(args);
      return r.ok ? { ts: r.value.ts } : null;
    },

    post,

    async update(args) {
      const r = await call("chat.update", args.channel, () =>
        client.chat.update({ channel: args.channel, ts: args.ts, text: args.text, blocks: args.blocks }),
      );
      return r.ok ? { ok: true, value: { ts: r.value.ts ?? args.ts } } : r;
    },

    async remove(channel, ts) {
      return asVoid(await call("chat.delete", channel, () => client.chat.delete({ channel, ts })));
    },

    async permalink(channel, ts) {
      const r = await call("chat.getPermalink", channel, () => client.chat.getPermalink({ channel, message_ts: ts }));
      if (!r.ok) return r;
      return r.value.permalink ? { ok: true, value: r.value.permalink } : toFailure("no_permalink");
    },

    async ephemeral(args) {
      return asVoid(await call("chat.postEphemeral", args.channel, () =>
        client.chat.postEphemeral({ channel: args.channel, user: args.user, text: args.text, blocks: args.blocks, thread_ts: args.threadTs }),
      ));
    },
  };
}

function reactionMethods(client: SlackClient, call: Call): Pick<SlackWeb, "react" | "unreact"> {
  return {
    async react(channel, ts, name) {
      const r = await call("reactions.add", channel, () => client.reactions.add({ channel, timestamp: ts, name }));
      if (r.ok || r.code === "already_reacted") return { ok: true, value: null };
      return r;
    },

    async unreact(channel, ts, name) {
      const r = await call("reactions.remove", channel, () => client.reactions.remove({ channel, timestamp: ts, name }));
      if (r.ok || r.code === "no_reaction") return { ok: true, value: null };
      return r;
    },
  };
}

function conversationMethods(client: SlackClient, call: Call): Pick<SlackWeb, "openModal" | "dm"> {
  return {
    async openModal(triggerId, view) {
      return asVoid(await call("views.open", triggerId, () => client.views.open({ trigger_id: triggerId, view })));
    },

    async dm(slackId, text) {
      const opened = await call("conversations.open", `dm:${slackId}`, () => client.conversations.open({ users: slackId }));
      if (!opened.ok) return opened;
      const channel = opened.value.channel?.id;
      if (!channel) return toFailure("no_channel");
      const sent = await call("chat.postMessage", channel, () =>
        client.chat.postMessage({ channel, text, unfurl_links: false, unfurl_media: false }),
      );
      return sent.ok ? { ok: true } : sent;
    },
  };
}

// The fields of a users.info reply that these methods read. Slack's own type is wider; this keeps the reads explicit.
type RawUser = {
  name?: string;
  real_name?: string;
  team_id?: string;
  is_bot?: boolean;
  is_app_user?: boolean;
  deleted?: boolean;
  is_restricted?: boolean;
  is_ultra_restricted?: boolean;
  is_stranger?: boolean;
  profile?: { display_name?: string; image_512?: string; image_192?: string; is_custom_image?: boolean };
};

function memberOf(raw: unknown): MemberProfile {
  const user = (raw ?? {}) as RawUser;
  const shown = user.profile?.display_name || user.real_name || user.name || "";
  return {
    name: shown,
    bot: Boolean(user.is_bot || user.is_app_user),
    deleted: Boolean(user.deleted),
    guest: Boolean(user.is_restricted || user.is_ultra_restricted || user.is_stranger),
    teamId: user.team_id ?? "",
    // Only a picture the member uploaded counts. Slack's fallback image for a member with no photo is not a picture to pixelate,
    // so the flag must be exactly true; a missing flag is treated as no picture (fail closed).
    avatarUrl: user.profile?.is_custom_image === true ? user.profile.image_512 || user.profile.image_192 || "" : "",
  };
}

// files.uploadV2 answers with the completed uploads; each one lists its files, and the first id is the picture.
function firstFileId(result: unknown): string | undefined {
  const completed = (result as { files?: { files?: { id?: string }[] }[] }).files ?? [];
  return completed[0]?.files?.[0]?.id;
}

// Joining a channel, and a user's profile for the welcome check and the ship log's name.
function memberMethods(client: SlackClient, call: Call): Pick<SlackWeb, "join" | "invite" | "userInfo" | "member"> {
  return {
    async join(channel) {
      const r = await call("conversations.join", channel, () => client.conversations.join({ channel }));
      if (r.ok || r.code === "already_in_channel") return { ok: true, value: null };
      return r;
    },

    // One person per call, so a comma list can never invite a second person by accident.
    async invite(channel, slackId) {
      const r = await call("conversations.invite", channel, () => client.conversations.invite({ channel, users: slackId }));
      if (r.ok || r.code === "already_in_channel") return { ok: true, value: null };
      return r;
    },

    async userInfo(slackId) {
      const r = await call("users.info", slackId, () => client.users.info({ user: slackId }));
      if (!r.ok) return r;
      const user = r.value.user;
      const shown = user?.profile?.display_name || user?.real_name;
      const name = shown || user?.name || "";
      return { ok: true, value: { bot: Boolean(user?.is_bot || user?.is_app_user), name } };
    },

    async member(slackId) {
      const r = await call("users.info", slackId, () => client.users.info({ user: slackId }));
      return r.ok ? { ok: true, value: memberOf(r.value.user) } : r;
    },
  };
}

// Pictures the bot posts itself. A file is uploaded to a channel with a comment, and can be deleted later by its id.
function fileMethods(client: SlackClient, call: Call): Pick<SlackWeb, "uploadFile" | "deleteFile"> {
  return {
    async uploadFile(args) {
      const r = await call("files.uploadV2", args.channel, () =>
        client.files.uploadV2({ channel_id: args.channel, file: Buffer.from(args.file), filename: args.filename, initial_comment: args.comment }),
      );
      if (!r.ok) return r;
      const fileId = firstFileId(r.value);
      return fileId ? { ok: true, value: { fileId } } : toFailure("no_file_id");
    },

    async deleteFile(fileId) {
      if (!FILE_ID.test(fileId)) return toFailure("invalid_file_id");
      return asVoid(await call("files.delete", fileId, () => client.files.delete({ file: fileId })));
    },
  };
}

export function createSlackWeb(client: SlackClient, deps: SlackWebDeps): SlackWeb {
  const call = createCall(deps);
  return {
    ...messageMethods(client, call),
    ...reactionMethods(client, call),
    ...conversationMethods(client, call),
    ...memberMethods(client, call),
    ...fileMethods(client, call),
  };
}

// One SlackWeb per client, so every module shares the same per-channel limiter.
const webs = new WeakMap<SlackClient, SlackWeb>();
export function getSlackWeb(client: SlackClient, log: Logger): SlackWeb {
  let web = webs.get(client);
  if (!web) {
    web = createSlackWeb(client, { log });
    webs.set(client, web);
  }
  return web;
}

// The Slack client's defaults are no timeout and ten retries over about thirty minutes: a stuck call could stall the outbox poller
// with no log line, and a retried post after a network error could reach Slack twice. Here a call gives up after ten seconds, the
// client retries nothing itself, and a rate limit is raised as an error so createCall waits out Retry-After and tries again.
export const SLACK_CLIENT_OPTIONS = { timeout: 10_000, retryConfig: { retries: 0 }, rejectRateLimitedCalls: true } as const;

// The options the Bolt app is built with. Separate so a test can check them without constructing an app, which calls Slack.
export function slackAppOptions(config: Config): AppOptions {
  return {
    clientOptions: { ...SLACK_CLIENT_OPTIONS, retryConfig: { ...SLACK_CLIENT_OPTIONS.retryConfig } },
    token: config.slackBotToken,
    appToken: config.slackAppToken,
    socketMode: true,
    logLevel: LogLevel.ERROR,
  };
}

export function createSlackApp(config: Config, opts: { log: Logger }): App {
  const app = new App(slackAppOptions(config));

  // Slack retries an event it thinks was lost; the retry keeps the same event_id, so one copy is enough.
  const seen = createSeenSet(1000);
  app.use(async ({ body, next }) => {
    const id = eventIdOf(body);
    if (id !== undefined && !seen.add(id)) {
      opts.log.debug("duplicate_event_ignored");
      return;
    }
    await next();
  });

  app.error(async (err) => {
    opts.log.error("bolt_error", { error: err });
  });

  return app;
}

// Bolt keeps its receiver private and offers no connection events of its own (health.test.ts fails if an upgrade moves this).
export function slackSocket(app: App): SocketModeReceiver["client"] {
  return (app as unknown as { receiver: SocketModeReceiver }).receiver.client;
}

export function eventIdOf(body: unknown): string | undefined {
  if (typeof body === "object" && body !== null && "event_id" in body) {
    const id = (body as { event_id?: unknown }).event_id;
    return typeof id === "string" ? id : undefined;
  }
  return undefined;
}
