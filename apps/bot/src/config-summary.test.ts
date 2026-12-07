import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "./config";

const LEAD = "U0000000LEAD";
const SUMMARY = "C0000000SUMM0";
const PRIVATE = "G0000000PRIV1";
const HELP = "C0000000HELP0";
const base = {
  SLACK_BOT_TOKEN: "xoxb-test-token",
  SLACK_SIGNING_SECRET: "0123456789abcdef0123456789abcdef",
  SITE_BASE_URL: "https://site.example.test/",
  SERVICE_KEY_SLACK_BOT: "k".repeat(40),
  ANTHROPIC_API_KEY: "sk-test-key",
  SAFEGUARD_LEAD_SLACK_IDS: LEAD,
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

describe("summary channels", () => {
  test("off by default, with an empty list", () => {
    expect(loadConfig({ ...base }).summaryChannelIds).toEqual([]);
  });

  test("accepts public and private channel ids, comma separated", () => {
    expect(loadConfig({ ...base, SUMMARY_CHANNEL_IDS: `${SUMMARY}, ${PRIVATE}` }).summaryChannelIds).toEqual([SUMMARY, PRIVATE]);
  });

  test("refuses a value that is not a channel id", () => {
    expect(problemsOf({ ...base, SUMMARY_CHANNEL_IDS: "U0000000USER" })).toEqual([
      "SUMMARY_CHANNEL_IDS contains a value that is not a valid Slack channel id",
    ]);
  });

  test("needs the model key and a safeguarding lead when a channel is listed", () => {
    expect(problemsOf({ ...base, ANTHROPIC_API_KEY: "", SUMMARY_CHANNEL_IDS: SUMMARY })).toEqual(["SUMMARY_CHANNEL_IDS needs ANTHROPIC_API_KEY"]);
    expect(problemsOf({ ...base, SAFEGUARD_LEAD_SLACK_IDS: "", SUMMARY_CHANNEL_IDS: SUMMARY })).toEqual(["SUMMARY_CHANNEL_IDS needs SAFEGUARD_LEAD_SLACK_IDS"]);
  });

  test("is never the help channel", () => {
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, SUMMARY_CHANNEL_IDS: HELP })).toEqual(["SUMMARY_CHANNEL_IDS must not include HELP_CHANNEL_ID"]);
  });

  test("an empty list needs none of the above", () => {
    expect(problemsOf({ ...base, ANTHROPIC_API_KEY: "", SAFEGUARD_LEAD_SLACK_IDS: "" })).toEqual([]);
  });
});
