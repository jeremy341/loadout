import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "./config";

const HELP = "C0000000HELP0";
const AVATAR = "C0000000AVA1";
const PRIVATE = "G0000000PRV1";
const base = {
  SLACK_BOT_TOKEN: "xoxb-test-token",
  SLACK_APP_TOKEN: "xapp-1-test-token",
  DATABASE_URL: "postgresql://bot:secret@db.example.test:5432/loadout",
  SITE_BASE_URL: "https://site.example.test/",
  SERVICE_KEY_SLACK_BOT: "k".repeat(40),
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

describe("pixel avatar channels", () => {
  test("off by default, with an empty list and no key needed", () => {
    expect(loadConfig({ ...base }).avatarChannelIds).toEqual([]);
  });

  test("takes a public or a private channel list", () => {
    expect(loadConfig({ ...base, AVATAR_CHANNEL_IDS: `${AVATAR}, ${PRIVATE}` }).avatarChannelIds).toEqual([AVATAR, PRIVATE]);
  });

  test("refuses the help channel, which handles tickets", () => {
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, AVATAR_CHANNEL_IDS: `${AVATAR},${HELP}` })).toEqual([
      "AVATAR_CHANNEL_IDS must not include HELP_CHANNEL_ID",
    ]);
  });

  test("refuses a value that is not a channel id", () => {
    expect(problemsOf({ ...base, AVATAR_CHANNEL_IDS: "U0000000USER1" })).toEqual([
      "AVATAR_CHANNEL_IDS contains a value that is not a valid Slack channel id",
    ]);
  });
});
