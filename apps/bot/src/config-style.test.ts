import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "./config";

const TRAINING = "C0000000TRAIN";
const HELP = "C0000000HELP0";
const base = {
  SLACK_BOT_TOKEN: "xoxb-test-token",
  SLACK_APP_TOKEN: "xapp-1-test-token",
  DATABASE_URL: "postgresql://bot:secret@db.example.test:5432/loadout",
  SITE_BASE_URL: "https://site.example.test/",
  SERVICE_KEY_SLACK_BOT: "k".repeat(40),
  ANTHROPIC_API_KEY: "sk-test-key",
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

describe("style training channel", () => {
  test("off by default, with an empty channel", () => {
    expect(loadConfig({ ...base }).styleTrainingChannelId).toBe("");
  });

  test("accepts one channel id", () => {
    expect(loadConfig({ ...base, STYLE_TRAINING_CHANNEL_ID: TRAINING }).styleTrainingChannelId).toBe(TRAINING);
  });

  test("refuses a value that is not a channel id", () => {
    expect(problemsOf({ ...base, STYLE_TRAINING_CHANNEL_ID: "U0000000USER" })).toEqual(["STYLE_TRAINING_CHANNEL_ID is not a valid Slack channel id"]);
  });

  test("needs the model key", () => {
    expect(problemsOf({ ...base, ANTHROPIC_API_KEY: "", STYLE_TRAINING_CHANNEL_ID: TRAINING })).toEqual(["STYLE_TRAINING_CHANNEL_ID needs ANTHROPIC_API_KEY"]);
  });

  test("is never the help channel", () => {
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, STYLE_TRAINING_CHANNEL_ID: HELP })).toEqual(["STYLE_TRAINING_CHANNEL_ID must not be HELP_CHANNEL_ID"]);
  });
});
