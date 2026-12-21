import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig, redact } from "./config";

const KEY = "k".repeat(40);
const LEAD = "U0000000LEAD";
const WELCOME_CHANNEL = "C0000000WELCOME";
const base = {
  SLACK_BOT_TOKEN: "xoxb-test-token",
  SLACK_APP_TOKEN: "xapp-1-test-token",
  DATABASE_URL: "postgresql://bot:secret@db.example.test:5432/loadout",
  SITE_BASE_URL: "https://site.example.test/",
  SERVICE_KEY_SLACK_BOT: KEY,
};

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) return err.problems;
    throw err;
  }
  return [];
}

describe("loadConfig", () => {
  test("applies defaults and strips the trailing slash from the site url", () => {
    const config = loadConfig({ ...base });
    expect(config.botName).toBe("Hannes");
    expect(config.siteBaseUrl).toBe("https://site.example.test");
    expect(config.port).toBe(3000);
    expect(config.logLevel).toBe("info");
    expect(config.helpChannelId).toBe("");
    expect(config.emoji).toEqual({ open: "eyes", resolved: "white_check_mark" });
    expect(config.orphanReply).toBe("thx orphan");
  });

  test("reads optional ids and admin list", () => {
    const config = loadConfig({
      ...base,
      BOT_NAME: "Bolt",
      HELP_CHANNEL_ID: "C0000000001",
      ADMIN_SLACK_IDS: "U0000000001, U0000000002",
      PORT: "8080",
      LOG_LEVEL: "debug",
    });
    expect(config.helpChannelId).toBe("C0000000001");
    expect(config.adminSlackIds).toEqual(["U0000000001", "U0000000002"]);
    expect(config.port).toBe(8080);
    expect(config.logLevel).toBe("debug");
  });

  test("reports every missing required value on its own line", () => {
    const problems = problemsOf({});
    expect(problems).toContain("SLACK_BOT_TOKEN is required");
    expect(problems).toContain("SLACK_APP_TOKEN is required");
    expect(problems).toContain("SITE_BASE_URL is required");
    expect(problems).toContain("SERVICE_KEY_SLACK_BOT is required");
    expect(problems).toContain("DATABASE_URL is required");
    expect(problems.length).toBe(5);
  });

  test("Socket Mode needs the app-level token, and a signing secret is no longer read", () => {
    expect(problemsOf({ ...base, SLACK_APP_TOKEN: "xapp-replace-me" })).toEqual([
      "SLACK_APP_TOKEN must be the app-level token (xapp-...) with connections:write, not a placeholder",
    ]);
    expect(problemsOf({ ...base, SLACK_APP_TOKEN: "xoxb-not-an-app-token" })).toEqual([
      "SLACK_APP_TOKEN must be the app-level token (xapp-...) with connections:write, not a placeholder",
    ]);
    expect(loadConfig({ ...base, SLACK_SIGNING_SECRET: "anything" }).slackAppToken).toBe("xapp-1-test-token");
  });

  test("the database must be a Postgres URL, except for the local in-memory site", () => {
    expect(problemsOf({ ...base, DATABASE_URL: "mysql://db.example.test/loadout" })).toEqual(["DATABASE_URL must be a postgres:// or postgresql:// URL"]);
    expect(problemsOf({ ...base, DATABASE_URL: "not a url" })).toEqual(["DATABASE_URL must be a postgres:// or postgresql:// URL"]);
    expect(loadConfig({ ...base, DATABASE_URL: "", SITE_BASE_URL: "http://localhost:3000", BOT_FAKE_SITE: "1" }).databaseUrl).toBe("");
  });

  test("everything is on by default, and each switch can still turn its feature off", () => {
    const config = loadConfig({ ...base });
    expect(config.chatEnabled).toBe(true);
    expect(config.memoryLearningEnabled).toBe(true);
    expect(config.joinInPercent).toBe(45);
    expect(config.joinInCooldownMinutes).toBe(10);
    expect(config.docsAnswersEnabled).toBe(true);
    expect(config.calculatorsEnabled).toBe(true);
    expect(config.trackAdvisorEnabled).toBe(true);
    expect(config.communityFactsEnabled).toBe(true);
    expect(config.memoryViewEnabled).toBe(true);
    const off = loadConfig({
      ...base, CHAT_ENABLED: "false", MEMORY_LEARNING_ENABLED: "false", DOCS_ANSWERS_ENABLED: "false", CALCULATORS_ENABLED: "false",
      TRACK_ADVISOR_ENABLED: "false", COMMUNITY_FACTS_ENABLED: "false", MEMORY_VIEW_ENABLED: "false", CHAT_JOIN_IN_PERCENT: "0",
    });
    expect([off.chatEnabled, off.memoryLearningEnabled, off.docsAnswersEnabled, off.calculatorsEnabled, off.trackAdvisorEnabled]).toEqual([false, false, false, false, false]);
    expect([off.communityFactsEnabled, off.memoryViewEnabled, off.joinInPercent]).toEqual([false, false, 0]);
    expect(problemsOf({ ...base, CHAT_JOIN_IN_PERCENT: "101" })).toEqual(["CHAT_JOIN_IN_PERCENT must be a whole number from 0 to 100"]);
  });

  test("the thrown message has one line per problem", () => {
    try {
      loadConfig({});
      throw new Error("expected failure");
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as Error).message.split("\n").length).toBe(5);
    }
  });

  test("rejects short service keys without echoing them", () => {
    const problems = problemsOf({ ...base, SERVICE_KEY_SLACK_BOT: "short-secret-value" });
    expect(problems).toEqual(["SERVICE_KEY_SLACK_BOT must be at least 32 characters"]);
    expect(problems.join(" ")).not.toContain("short-secret-value");
  });

  test("refuses the example placeholders for the service key and the bot token", () => {
    expect(problemsOf({ ...base, SERVICE_KEY_SLACK_BOT: "replace-with-at-least-32-characters-of-random-text" })).toEqual([
      "SERVICE_KEY_SLACK_BOT must be a random key, not the placeholder from .env.example",
    ]);
    expect(problemsOf({ ...base, SLACK_BOT_TOKEN: "xoxb-replace-me" })).toEqual(["SLACK_BOT_TOKEN must be the bot token (xoxb-...) from the Slack app, not a placeholder"]);
    expect(problemsOf({ ...base, SLACK_BOT_TOKEN: "xoxp-user-token-value" })).toEqual(["SLACK_BOT_TOKEN must be the bot token (xoxb-...) from the Slack app, not a placeholder"]);
  });

  test("checks Slack id shape for every id input", () => {
    const problems = problemsOf({
      ...base,
      HELP_CHANNEL_ID: "channel-one",
      ADMIN_SLACK_IDS: "U0000000001,nope",
      ORPHAN_BOT_ID: "B0",
    });
    expect(problems).toContain("HELP_CHANNEL_ID is not a valid Slack id");
    expect(problems).toContain("ADMIN_SLACK_IDS contains a value that is not a valid Slack id");
    expect(problems).toContain("ORPHAN_BOT_ID is not a valid Slack id");
  });

  test("validates the site url", () => {
    expect(problemsOf({ ...base, SITE_BASE_URL: "not a url" })).toEqual([
      "SITE_BASE_URL must be an http or https URL with no query string",
    ]);
    expect(problemsOf({ ...base, SITE_BASE_URL: "ftp://site.example.test" })).toHaveLength(1);
    expect(problemsOf({ ...base, SITE_BASE_URL: "https://site.example.test?x=1" })).toHaveLength(1);
  });

  // The in-memory site loses helpers, tickets, jobs and the outbox on restart, so it is refused anywhere but a local site address.
  test("the fake site is off by default and runs only against a local site address", () => {
    expect(loadConfig(base).fakeSite).toBe(false);
    expect(loadConfig({ ...base, BOT_FAKE_SITE: "0" }).fakeSite).toBe(false);
    expect(loadConfig({ ...base, BOT_FAKE_SITE: "1", SITE_BASE_URL: "http://localhost:3000" }).fakeSite).toBe(true);
    expect(loadConfig({ ...base, BOT_FAKE_SITE: "1", SITE_BASE_URL: "http://127.0.0.1:3000/" }).fakeSite).toBe(true);
    expect(loadConfig({ ...base, BOT_FAKE_SITE: "1", SITE_BASE_URL: "http://[::1]:3000" }).fakeSite).toBe(true);
    expect(problemsOf({ ...base, BOT_FAKE_SITE: "1" })).toEqual([
      "BOT_FAKE_SITE=1 is for local testing only: SITE_BASE_URL must be localhost, 127.0.0.1 or [::1]",
    ]);
    expect(problemsOf({ ...base, BOT_FAKE_SITE: "1", SITE_BASE_URL: "http://localhost.example.test" })).toHaveLength(1);
    expect(problemsOf({ ...base, BOT_FAKE_SITE: "maybe" })).toEqual(["BOT_FAKE_SITE must be true or false"]);
  });

  test("community facts default on and can be turned off", () => {
    expect(loadConfig(base).communityFactsEnabled).toBe(true);
    expect(loadConfig({ ...base, COMMUNITY_FACTS_ENABLED: "off" }).communityFactsEnabled).toBe(false);
  });

  test("memory viewing defaults on and can be turned off", () => {
    expect(loadConfig(base).memoryViewEnabled).toBe(true);
    expect(loadConfig({ ...base, MEMORY_VIEW_ENABLED: "off" }).memoryViewEnabled).toBe(false);
  });

  test("the welcome is on by default once its channel is set, and refused only when switched on without one", () => {
    expect(loadConfig(base).welcomeEnabled).toBe(false);
    expect(loadConfig({ ...base, WELCOME_CHANNEL_ID: WELCOME_CHANNEL }).welcomeEnabled).toBe(true);
    expect(loadConfig({ ...base, WELCOME_CHANNEL_ID: WELCOME_CHANNEL, WELCOME_ENABLED: "false" }).welcomeEnabled).toBe(false);
    expect(problemsOf({ ...base, WELCOME_ENABLED: "true" })).toEqual(["WELCOME_ENABLED=true needs WELCOME_CHANNEL_ID"]);
  });

  test("validates booleans and numbers", () => {
    expect(problemsOf({ ...base, WELCOME_ENABLED: "maybe" })).toEqual(["WELCOME_ENABLED must be true or false"]);
    expect(problemsOf({ ...base, PORT: "70000" })).toEqual(["PORT must be a whole number from 1 to 65535"]);
    expect(problemsOf({ ...base, PORT: "3.5" })).toHaveLength(1);
    expect(loadConfig({ ...base, WELCOME_ENABLED: "YES", WELCOME_CHANNEL_ID: WELCOME_CHANNEL }).welcomeEnabled).toBe(true);
  });

  test("model limits have defaults and bounds", () => {
    const config = loadConfig({ ...base });
    expect(config.aiDailyTokenBudget).toBe(200_000);
    expect(config.aiUserRequestsPerHour).toBe(20);
    const set = loadConfig({ ...base, AI_DAILY_TOKEN_BUDGET: "50000", AI_USER_REQUESTS_PER_HOUR: "5" });
    expect([set.aiDailyTokenBudget, set.aiUserRequestsPerHour]).toEqual([50000, 5]);
    expect(problemsOf({ ...base, AI_DAILY_TOKEN_BUDGET: "5" })).toEqual(["AI_DAILY_TOKEN_BUDGET must be a whole number from 1000 to 10000000"]);
    expect(problemsOf({ ...base, AI_USER_REQUESTS_PER_HOUR: "0" })).toEqual(["AI_USER_REQUESTS_PER_HOUR must be a whole number from 1 to 500"]);
  });

  test("rejects an unknown log level and a bad emoji name", () => {
    expect(problemsOf({ ...base, LOG_LEVEL: "trace" })).toEqual([
      "LOG_LEVEL must be debug, info, warn or error",
    ]);
    expect(problemsOf({ ...base, DESK_EMOJI_OPEN: ":eyes:" })).toEqual([
      "DESK_EMOJI_OPEN must be a Slack emoji name (lower case, no colons)",
    ]);
  });
});

describe("loadConfig: coin, reaction, welcome and log settings", () => {
  const LOG = "C0000000LOG";

  test("every new setting is off by default", () => {
    const config = loadConfig({ ...base });
    expect(config.deleteReactionEmoji).toBe("");
    expect(config.welcomeEnabled).toBe(false);
    expect(config.welcomeChannelId).toBe("");
    expect(config.logChannelId).toBe("");
  });

  test("reads the reaction name, the welcome switch and the two channel ids", () => {
    const config = loadConfig({ ...base, DELETE_REACTION_EMOJI: "wastebasket", WELCOME_ENABLED: "true", WELCOME_CHANNEL_ID: WELCOME_CHANNEL, LOG_CHANNEL_ID: LOG });
    expect(config.deleteReactionEmoji).toBe("wastebasket");
    expect(config.welcomeEnabled).toBe(true);
    expect(config.welcomeChannelId).toBe(WELCOME_CHANNEL);
    expect(config.logChannelId).toBe(LOG);
  });

  test("welcome needs its channel when switched on", () => {
    expect(problemsOf({ ...base, WELCOME_ENABLED: "true" })).toEqual(["WELCOME_ENABLED=true needs WELCOME_CHANNEL_ID"]);
  });

  test("the channel settings must be channel ids and the reaction a Slack emoji name", () => {
    expect(problemsOf({ ...base, LOG_CHANNEL_ID: "U0000000001" })).toEqual(["LOG_CHANNEL_ID is not a valid Slack channel id"]);
    expect(problemsOf({ ...base, WELCOME_CHANNEL_ID: "nope" })).toEqual(["WELCOME_CHANNEL_ID is not a valid Slack channel id"]);
    expect(problemsOf({ ...base, DELETE_REACTION_EMOJI: ":x:" })).toEqual([
      "DELETE_REACTION_EMOJI must be a Slack emoji name (lower case, no colons)",
    ]);
  });
});

describe("redact", () => {
  test("keeps the shape and hides the middle", () => {
    expect(redact("C0000000001")).toBe("C0...001");
    expect(redact("U1")).toBe("****");
    expect(redact("")).toBe("");
  });
});

describe("restored features", () => {
  test("Docs answers, calculators and the track advisor are on unless set off", () => {
    const on = loadConfig(base);
    expect([on.docsAnswersEnabled, on.calculatorsEnabled, on.trackAdvisorEnabled]).toEqual([true, true, true]);
    const off = loadConfig({ ...base, DOCS_ANSWERS_ENABLED: "false", CALCULATORS_ENABLED: "false", TRACK_ADVISOR_ENABLED: "false" });
    expect([off.docsAnswersEnabled, off.calculatorsEnabled, off.trackAdvisorEnabled]).toEqual([false, false, false]);
  });
});
