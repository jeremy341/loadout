// Reads and validates the environment.
// API: loadConfig(env) -> AppConfig (the Config contract plus the desk emoji names), or throws ConfigError whose
// message has one readable line per problem. redact(id) shortens a Slack id for logs.
// Secret values are never echoed in an error message.
import { DEFAULT_DAILY_TOKEN_BUDGET, DEFAULT_USER_REQUESTS_PER_HOUR } from "./limits";
import type { Config } from "./types";

export type AppConfig = Config & { emoji: { open: string; resolved: string } };

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(problems.map((p) => `- ${p}`).join("\n"));
    this.name = "ConfigError";
  }
}

// Slack ids: C (channel), G (group), U (user), B (bot), W (workspace user), then 8 to 20 capitals or digits.
const SLACK_ID = /^[CGUBW][A-Z0-9]{8,20}$/;
const USER_ID = /^[UW][A-Z0-9]{8,20}$/;
const CHANNEL_ID = /^C[A-Z0-9]{8,20}$/;
const CHANNEL_OR_GROUP = /^[CG][A-Z0-9]{8,20}$/;
// Slack emoji names are lower case words; the bot only ever uses them in reactions.
const EMOJI_NAME = /^[a-z0-9_+-]{1,64}$/;
const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
const TRUE_WORDS = ["true", "1", "yes", "on"];
const FALSE_WORDS = ["false", "0", "no", "off"];

type Env = Record<string, string | undefined>;
type IdShape = { pattern: RegExp; noun: string };
const ANY_ID: IdShape = { pattern: SLACK_ID, noun: "Slack id" };
const USER_IDS: IdShape = { pattern: USER_ID, noun: "Slack user id" };
// Public or private channel ids: the recap reads the channels it is listed for, and a private channel is listed by its G id.
const CHANNEL_OR_GROUP_IDS: IdShape = { pattern: CHANNEL_OR_GROUP, noun: "Slack channel id" };

// Collects problems while the sections read their values, so one bad value never hides the others.
type Reader = {
  problems: string[];
  get(name: string): string;
  required(name: string): string;
  optionalId(name: string): string;
  optionalChannel(name: string): string;
  idList(name: string, shape?: IdShape): string[];
  bool(name: string, fallback: boolean): boolean;
  integer(name: string, fallback: number, min: number, max: number): number;
};

function createReader(env: Env): Reader {
  const problems: string[] = [];
  const get = (name: string): string => (env[name] ?? "").trim();
  return {
    problems,
    get,
    required(name) {
      const value = get(name);
      if (!value) problems.push(`${name} is required`);
      return value;
    },
    // Optional id: empty means the feature is off, otherwise it must look like a Slack id.
    optionalId(name) {
      const value = get(name);
      if (value && !SLACK_ID.test(value)) problems.push(`${name} is not a valid Slack id`);
      return value;
    },
    // Optional channel id (public or private): empty means the feature is off.
    optionalChannel(name) {
      const value = get(name);
      if (value && !CHANNEL_OR_GROUP.test(value)) problems.push(`${name} is not a valid Slack channel id`);
      return value;
    },
    idList(name, shape = ANY_ID) {
      const items = get(name).split(",").map((s) => s.trim()).filter(Boolean);
      if (items.some((item) => !shape.pattern.test(item))) problems.push(`${name} contains a value that is not a valid ${shape.noun}`);
      return items;
    },
    bool(name, fallback) {
      const value = get(name).toLowerCase();
      if (value === "") return fallback;
      if (TRUE_WORDS.includes(value)) return true;
      if (FALSE_WORDS.includes(value)) return false;
      problems.push(`${name} must be true or false`);
      return fallback;
    },
    integer(name, fallback, min, max) {
      const value = get(name);
      if (value === "") return fallback;
      const n = Number(value);
      if (!Number.isInteger(n) || n < min || n > max) {
        problems.push(`${name} must be a whole number from ${min} to ${max}`);
        return fallback;
      }
      return n;
    },
  };
}

function readSite(r: Reader): Pick<Config, "siteBaseUrl" | "serviceKey" | "fakeSite"> {
  const serviceKey = r.required("SERVICE_KEY_SLACK_BOT");
  if (serviceKey && serviceKey.length < 32) r.problems.push("SERVICE_KEY_SLACK_BOT must be at least 32 characters");
  else if (serviceKey && isPlaceholderSecret(serviceKey)) {
    r.problems.push("SERVICE_KEY_SLACK_BOT must be a random key, not the placeholder from .env.example");
  }
  const siteBaseUrl = readSiteUrl(r);
  // The in-memory site keeps helpers, tickets, jobs and the outbox in memory, so a stray flag on a real host would lose them and
  // never drain the real outbox. It runs only when the site address is this machine.
  const fakeSite = r.bool("BOT_FAKE_SITE", false);
  if (fakeSite && siteBaseUrl && !isLocalUrl(siteBaseUrl)) {
    r.problems.push("BOT_FAKE_SITE=1 is for local testing only: SITE_BASE_URL must be localhost, 127.0.0.1 or [::1]");
  }
  return { siteBaseUrl, serviceKey, fakeSite };
}

function isLocalUrl(value: string): boolean {
  const host = new URL(value).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function isPlainWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const webProtocol = url.protocol === "https:" || url.protocol === "http:";
    const hasQueryOrHash = url.search !== "" || url.hash !== "";
    return webProtocol && !hasQueryOrHash;
  } catch {
    return false;
  }
}

function readSiteUrl(r: Reader): string {
  const value = r.required("SITE_BASE_URL");
  if (!value) return "";
  if (isPlainWebUrl(value)) return value.replace(/\/+$/, "");
  r.problems.push("SITE_BASE_URL must be an http or https URL with no query string");
  return "";
}

function isPlaceholderSecret(value: string): boolean {
  const tooShort = value.length < 32;
  const looksLikePlaceholder = /^replace[-_]/i.test(value);
  return tooShort || looksLikePlaceholder;
}

function readSlack(r: Reader): Pick<Config, "slackBotToken" | "slackAppToken"> {
  // A bot token starts with xoxb-. The example file's value is a placeholder with that prefix, so it is refused by name.
  const botToken = r.required("SLACK_BOT_TOKEN");
  if (botToken && (!botToken.startsWith("xoxb-") || /^xoxb-replace/i.test(botToken))) {
    r.problems.push("SLACK_BOT_TOKEN must be the bot token (xoxb-...) from the Slack app, not a placeholder");
  }
  // Socket Mode: the bot opens an outbound connection to Slack with an app-level token (xapp-, scope connections:write), so it needs no
  // public address and no signing secret. Events, interactivity and slash commands all arrive over that connection.
  const appToken = r.required("SLACK_APP_TOKEN");
  if (appToken && (!appToken.startsWith("xapp-") || /^xapp-replace/i.test(appToken))) {
    r.problems.push("SLACK_APP_TOKEN must be the app-level token (xapp-...) with connections:write, not a placeholder");
  }
  return { slackBotToken: botToken, slackAppToken: appToken };
}

// The bot's own database connection. Only the in-memory site (local testing) runs without one.
function readDatabase(r: Reader, fakeSite: boolean): Pick<Config, "databaseUrl"> {
  const databaseUrl = r.get("DATABASE_URL");
  if (fakeSite) return { databaseUrl };
  if (!databaseUrl) {
    r.problems.push("DATABASE_URL is required");
    return { databaseUrl };
  }
  try {
    const protocol = new URL(databaseUrl).protocol;
    if (protocol !== "postgres:" && protocol !== "postgresql:") r.problems.push("DATABASE_URL must be a postgres:// or postgresql:// URL");
  } catch {
    r.problems.push("DATABASE_URL must be a postgres:// or postgresql:// URL");
  }
  return { databaseUrl };
}

function readNames(r: Reader): Pick<Config, "botName"> {
  const botName = r.get("BOT_NAME") || "Hannes";
  return { botName };
}

function readChannels(r: Reader): Pick<Config, "helpChannelId" | "adminSlackIds" | "orphanBotId" | "orphanReply"> {
  const orphanReply = r.get("ORPHAN_REPLY") || "thx orphan";
  if (orphanReply.length > 200) r.problems.push("ORPHAN_REPLY must be at most 200 characters");
  return {
    helpChannelId: r.optionalId("HELP_CHANNEL_ID"),
    adminSlackIds: r.idList("ADMIN_SLACK_IDS"),
    orphanBotId: r.optionalId("ORPHAN_BOT_ID"),
    orphanReply,
  };
}

function readEmoji(r: Reader): AppConfig["emoji"] {
  const open = r.get("DESK_EMOJI_OPEN") || "eyes";
  const resolved = r.get("DESK_EMOJI_RESOLVED") || "white_check_mark";
  for (const [name, value] of [["DESK_EMOJI_OPEN", open], ["DESK_EMOJI_RESOLVED", resolved]] as const) {
    if (!EMOJI_NAME.test(value)) r.problems.push(`${name} must be a Slack emoji name (lower case, no colons)`);
  }
  return { open, resolved };
}

function readLogLevel(r: Reader): Config["logLevel"] {
  const level = r.get("LOG_LEVEL") || "info";
  if ((LOG_LEVELS as readonly string[]).includes(level)) return level as Config["logLevel"];
  r.problems.push("LOG_LEVEL must be debug, info, warn or error");
  return "info";
}

type AiConfig = Pick<Config, "aiDailyTokenBudget" | "aiUserRequestsPerHour" | "anthropicApiKey">;

function readAi(r: Reader): AiConfig {
  return {
    anthropicApiKey: r.get("ANTHROPIC_API_KEY"),
    aiDailyTokenBudget: r.integer("AI_DAILY_TOKEN_BUDGET", DEFAULT_DAILY_TOKEN_BUDGET, 1000, 10_000_000),
    aiUserRequestsPerHour: r.integer("AI_USER_REQUESTS_PER_HOUR", DEFAULT_USER_REQUESTS_PER_HOUR, 1, 500),
  };
}

type RecapConfig = Pick<Config, "recapChannelIds" | "recapEverywhere">;

// Channel recap (W2.5): off until a channel is listed. It needs the model key, and it is
// never the help channel.
function readRecap(r: Reader, ai: AiConfig, helpChannelId: string): RecapConfig {
  const recapChannelIds = r.idList("RECAP_CHANNEL_IDS", CHANNEL_OR_GROUP_IDS);
  const listed = recapChannelIds.length > 0;
  const refusals: [boolean, string][] = [
    [listed && !ai.anthropicApiKey, "RECAP_CHANNEL_IDS needs ANTHROPIC_API_KEY"],
    [helpChannelId !== "" && recapChannelIds.includes(helpChannelId), "RECAP_CHANNEL_IDS must not include HELP_CHANNEL_ID"],
  ];
  for (const [refused, problem] of refusals) {
    if (refused) r.problems.push(problem);
  }
  // With none listed, a recap works in any channel the bot is in, once the model key is set (as Pixl's bot's does).
  return { recapChannelIds, recapEverywhere: !listed && ai.anthropicApiKey !== "" };
}

type StyleConfig = Pick<Config, "styleTrainingChannelId">;

// Style training (W2.4): one channel, off until it is set. It needs the model key, as recap does, and it is
// never the help channel.
function readStyle(r: Reader, ai: AiConfig, helpChannelId: string): StyleConfig {
  const styleTrainingChannelId = r.optionalChannel("STYLE_TRAINING_CHANNEL_ID");
  const listed = styleTrainingChannelId !== "";
  const refusals: [boolean, string][] = [
    [listed && !ai.anthropicApiKey, "STYLE_TRAINING_CHANNEL_ID needs ANTHROPIC_API_KEY"],
    [listed && styleTrainingChannelId === helpChannelId, "STYLE_TRAINING_CHANNEL_ID must not be HELP_CHANNEL_ID"],
  ];
  for (const [refused, problem] of refusals) {
    if (refused) r.problems.push(problem);
  }
  return { styleTrainingChannelId };
}

type SummaryConfig = Pick<Config, "summaryChannelIds" | "summaryEverywhere">;

// Daily channel summary (W2.6): off until a channel is listed. It needs the model key, as recap does, and it is
// never the help channel.
function readSummary(r: Reader, ai: AiConfig, helpChannelId: string): SummaryConfig {
  const summaryChannelIds = r.idList("SUMMARY_CHANNEL_IDS", CHANNEL_OR_GROUP_IDS);
  const listed = summaryChannelIds.length > 0;
  const refusals: [boolean, string][] = [
    [listed && !ai.anthropicApiKey, "SUMMARY_CHANNEL_IDS needs ANTHROPIC_API_KEY"],
    [helpChannelId !== "" && summaryChannelIds.includes(helpChannelId), "SUMMARY_CHANNEL_IDS must not include HELP_CHANNEL_ID"],
  ];
  for (const [refused, problem] of refusals) {
    if (refused) r.problems.push(problem);
  }
  // With none listed, "compact" and "yesterday" work in any channel the bot is in, once the model key is set. The stored daily run
  // still needs a listed channel.
  return { summaryChannelIds, summaryEverywhere: !listed && ai.anthropicApiKey !== "" };
}

type FeatureConfig = Pick<Config, "deleteReactionEmoji" | "welcomeEnabled" | "welcomeChannelId" | "welcomePingSlackId" | "logChannelId">;

// The staff features: delete a bot message by reaction, the public welcome and the ship log. The welcome is on by default and
// runs once WELCOME_CHANNEL_ID names its channel; WELCOME_ENABLED=true written out without a channel is a mistake and is refused.
function readFeatures(r: Reader): FeatureConfig {
  const deleteReactionEmoji = r.get("DELETE_REACTION_EMOJI");
  if (deleteReactionEmoji && !EMOJI_NAME.test(deleteReactionEmoji)) {
    r.problems.push("DELETE_REACTION_EMOJI must be a Slack emoji name (lower case, no colons)");
  }
  const welcomeEnabled = r.bool("WELCOME_ENABLED", true);
  const welcomeChannelId = r.optionalChannel("WELCOME_CHANNEL_ID");
  const switchedOn = TRUE_WORDS.includes(r.get("WELCOME_ENABLED").toLowerCase());
  if (switchedOn && !welcomeChannelId) r.problems.push("WELCOME_ENABLED=true needs WELCOME_CHANNEL_ID");
  return {
    deleteReactionEmoji,
    welcomeEnabled: welcomeEnabled && welcomeChannelId !== "",
    welcomeChannelId,
    welcomePingSlackId: r.optionalId("WELCOME_PING_SLACK_ID"),
    logChannelId: r.optionalChannel("LOG_CHANNEL_ID"),
  };
}

type ChatConfig = Pick<Config, "chatEnabled" | "joinInPercent" | "joinInCooldownMinutes" | "memoryLearningEnabled" | "braveSearchKey">;

// Conversation (the Pixorpheus parity change): the bot answers when it is named or @-mentioned in a channel it is in, answers direct
// messages, and now and then joins a conversation uninvited. It learns harmless facts about the people it talks with. All on by default.
// Each needs the model key to do anything; without it the bot stays quiet.
function readChat(r: Reader): ChatConfig {
  return {
    chatEnabled: r.bool("CHAT_ENABLED", true),
    joinInPercent: r.integer("CHAT_JOIN_IN_PERCENT", 45, 0, 100),
    joinInCooldownMinutes: r.integer("CHAT_JOIN_IN_COOLDOWN_MINUTES", 10, 1, 1440),
    memoryLearningEnabled: r.bool("MEMORY_LEARNING_ENABLED", true),
    // Web search in direct-message replies, on whenever the key is set.
    braveSearchKey: r.get("BRAVE_SEARCH_KEY"),
  };
}

type AvatarConfig = Pick<Config, "avatarChannelIds">;

// Pixel-art avatar command: off until a channel is listed. It needs no API key. It is never the help channel.
function readAvatar(r: Reader, helpChannelId: string): AvatarConfig {
  const avatarChannelIds = r.idList("AVATAR_CHANNEL_IDS", CHANNEL_OR_GROUP_IDS);
  if (helpChannelId !== "" && avatarChannelIds.includes(helpChannelId)) r.problems.push("AVATAR_CHANNEL_IDS must not include HELP_CHANNEL_ID");
  return { avatarChannelIds };
}

type SilenceConfig = Pick<Config, "silencedChannelIds" | "reviewChannelId" | "inviteMainChannelId">;
type SilenceOverlaps = { helpChannelId: string; styleTrainingChannelId: string; avatarChannelIds: readonly string[] };

// Silenced channels (W3.3), the review channel (W3.3) and the main invite channel (W3.7). A silenced channel can never be one of the
// channels the bot already speaks in on purpose: the help, training or avatar channel. The refusals name each overlap.
function readSilence(r: Reader, overlaps: SilenceOverlaps): SilenceConfig {
  const silencedChannelIds = r.idList("SILENCED_CHANNEL_IDS", CHANNEL_OR_GROUP_IDS);
  const reviewChannelId = r.optionalChannel("REVIEW_CHANNEL_ID");
  const reviewed = reviewChannelId !== "";
  const refusals: [boolean, string][] = [
    [silencedChannelIds.includes(overlaps.helpChannelId), "SILENCED_CHANNEL_IDS must not include HELP_CHANNEL_ID"],
    [silencedChannelIds.includes(overlaps.styleTrainingChannelId), "SILENCED_CHANNEL_IDS must not include STYLE_TRAINING_CHANNEL_ID"],
    [silencedChannelIds.some((id) => overlaps.avatarChannelIds.includes(id)), "SILENCED_CHANNEL_IDS must not include an AVATAR_CHANNEL_IDS channel"],
    [reviewed && reviewChannelId === overlaps.helpChannelId, "REVIEW_CHANNEL_ID must not be HELP_CHANNEL_ID"],
    [reviewed && reviewChannelId === overlaps.styleTrainingChannelId, "REVIEW_CHANNEL_ID must not be STYLE_TRAINING_CHANNEL_ID"],
    [reviewed && overlaps.avatarChannelIds.includes(reviewChannelId), "REVIEW_CHANNEL_ID must not be in AVATAR_CHANNEL_IDS"],
  ];
  for (const [refused, problem] of refusals) {
    if (refused) r.problems.push(problem);
  }
  return {
    silencedChannelIds,
    reviewChannelId,
    inviteMainChannelId: r.optionalChannel("INVITE_MAIN_CHANNEL_ID"),
  };
}

export function loadConfig(env: Env): AppConfig {
  const r = createReader(env);
  const channels = readChannels(r);
  const ai = readAi(r);
  const style = readStyle(r, ai, channels.helpChannelId);
  const avatar = readAvatar(r, channels.helpChannelId);
  const silence = readSilence(r, {
    helpChannelId: channels.helpChannelId,
    styleTrainingChannelId: style.styleTrainingChannelId,
    avatarChannelIds: avatar.avatarChannelIds,
  });
  const site = readSite(r);
  const config: AppConfig = {
    ...readNames(r),
    ...readSlack(r),
    ...site,
    ...readDatabase(r, site.fakeSite),
    ...channels,
    ...ai,
    ...readRecap(r, ai, channels.helpChannelId),
    ...style,
    ...readSummary(r, ai, channels.helpChannelId),
    ...avatar,
    ...silence,
    ...readFeatures(r),
    ...readChat(r),
    // Everything is on by default, as in Pixl's bot. Each switch still turns its feature off when set to false.
    communityFactsEnabled: r.bool("COMMUNITY_FACTS_ENABLED", true),
    memoryViewEnabled: r.bool("MEMORY_VIEW_ENABLED", true),
    docsAnswersEnabled: r.bool("DOCS_ANSWERS_ENABLED", true),
    calculatorsEnabled: r.bool("CALCULATORS_ENABLED", true),
    trackAdvisorEnabled: r.bool("TRACK_ADVISOR_ENABLED", true),
    port: r.integer("PORT", 3000, 1, 65535),
    logLevel: readLogLevel(r),
    emoji: readEmoji(r),
  };
  if (r.problems.length > 0) throw new ConfigError(r.problems);
  return config;
}

// Keeps the Slack id shape so logs stay useful, hides the middle so the full id never appears.
export function redact(id: string): string {
  if (!id) return "";
  if (id.length <= 4) return "****";
  return `${id.slice(0, 2)}...${id.slice(-3)}`;
}
