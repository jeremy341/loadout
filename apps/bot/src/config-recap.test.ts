import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "./config";

const RECAP = "C0000000RECAP";
const PRIVATE = "G0000000PRIV1";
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

describe("recap channels", () => {
  test("off by default, with an empty list", () => {
    expect(loadConfig({ ...base }).recapChannelIds).toEqual([]);
  });

  test("accepts public and private channel ids, comma separated", () => {
    expect(loadConfig({ ...base, RECAP_CHANNEL_IDS: `${RECAP}, ${PRIVATE}` }).recapChannelIds).toEqual([RECAP, PRIVATE]);
  });

  test("refuses a value that is not a channel id", () => {
    expect(problemsOf({ ...base, RECAP_CHANNEL_IDS: "U0000000USER" })).toEqual([
      "RECAP_CHANNEL_IDS contains a value that is not a valid Slack channel id",
    ]);
  });

  test("needs the model key and never the help channel", () => {
    expect(problemsOf({ ...base, ANTHROPIC_API_KEY: "", RECAP_CHANNEL_IDS: RECAP })).toEqual(["RECAP_CHANNEL_IDS needs ANTHROPIC_API_KEY"]);
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, RECAP_CHANNEL_IDS: HELP })).toEqual(["RECAP_CHANNEL_IDS must not include HELP_CHANNEL_ID"]);
  });
});
