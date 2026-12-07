import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "./config";

const HELP = "C0000000HELP0";
const TRAIN = "C0000000TRN1";
const AVATAR = "C0000000AVA1";
const SILENCED = "C0000000SIL1";
const SILENCED_PRIVATE = "G0000000SIL2";
const REVIEW = "C0000000REV1";
const MAIN = "C0000000MAI1";
const base = {
  SLACK_BOT_TOKEN: "xoxb-test-token",
  SLACK_SIGNING_SECRET: "0123456789abcdef0123456789abcdef",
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

describe("silenced channels, the review channel and the main invite channel", () => {
  test("all three are off by default", () => {
    const config = loadConfig({ ...base });
    expect(config.silencedChannelIds).toEqual([]);
    expect(config.reviewChannelId).toBe("");
    expect(config.inviteMainChannelId).toBe("");
  });

  test("read the silenced list (public or private channels) and the two single ids", () => {
    const config = loadConfig({ ...base, SILENCED_CHANNEL_IDS: `${SILENCED}, ${SILENCED_PRIVATE}`, REVIEW_CHANNEL_ID: REVIEW, INVITE_MAIN_CHANNEL_ID: MAIN });
    expect(config.silencedChannelIds).toEqual([SILENCED, SILENCED_PRIVATE]);
    expect(config.reviewChannelId).toBe(REVIEW);
    expect(config.inviteMainChannelId).toBe(MAIN);
  });

  test("refuses a silenced channel that is the help channel", () => {
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, SILENCED_CHANNEL_IDS: HELP })).toEqual([
      "SILENCED_CHANNEL_IDS must not include HELP_CHANNEL_ID",
    ]);
  });

  test("refuses a silenced channel that is the training channel", () => {
    // Training needs the model key and a safeguarding lead, so give both and only the overlap is refused.
    const problems = problemsOf({
      ...base,
      ANTHROPIC_API_KEY: "sk-test",
      SAFEGUARD_LEAD_SLACK_IDS: "U0000000LEAD",
      STYLE_TRAINING_CHANNEL_ID: TRAIN,
      SILENCED_CHANNEL_IDS: TRAIN,
    });
    expect(problems).toEqual(["SILENCED_CHANNEL_IDS must not include STYLE_TRAINING_CHANNEL_ID"]);
  });

  test("refuses a silenced channel that is on the avatar list", () => {
    expect(problemsOf({ ...base, AVATAR_CHANNEL_IDS: AVATAR, SILENCED_CHANNEL_IDS: AVATAR })).toEqual([
      "SILENCED_CHANNEL_IDS must not include an AVATAR_CHANNEL_IDS channel",
    ]);
  });

  test("refuses a review channel that is the help, training or avatar channel, and names each overlap", () => {
    expect(problemsOf({ ...base, HELP_CHANNEL_ID: HELP, REVIEW_CHANNEL_ID: HELP })).toEqual(["REVIEW_CHANNEL_ID must not be HELP_CHANNEL_ID"]);
    expect(problemsOf({ ...base, AVATAR_CHANNEL_IDS: AVATAR, REVIEW_CHANNEL_ID: AVATAR })).toEqual(["REVIEW_CHANNEL_ID must not be in AVATAR_CHANNEL_IDS"]);
    expect(
      problemsOf({
        ...base,
        ANTHROPIC_API_KEY: "sk-test",
        SAFEGUARD_LEAD_SLACK_IDS: "U0000000LEAD",
        STYLE_TRAINING_CHANNEL_ID: TRAIN,
        REVIEW_CHANNEL_ID: TRAIN,
      }),
    ).toEqual(["REVIEW_CHANNEL_ID must not be STYLE_TRAINING_CHANNEL_ID"]);
  });

  test("a channel may be both silenced and the review channel: no refusal (a decision, locked here)", () => {
    expect(problemsOf({ ...base, SILENCED_CHANNEL_IDS: REVIEW, REVIEW_CHANNEL_ID: REVIEW })).toEqual([]);
  });

  test("refuses a value that is not a channel id, and a bad review or invite id", () => {
    expect(problemsOf({ ...base, SILENCED_CHANNEL_IDS: "U0000000USER1" })).toEqual([
      "SILENCED_CHANNEL_IDS contains a value that is not a valid Slack channel id",
    ]);
    expect(problemsOf({ ...base, REVIEW_CHANNEL_ID: "nope" })).toEqual(["REVIEW_CHANNEL_ID is not a valid Slack channel id"]);
    expect(problemsOf({ ...base, INVITE_MAIN_CHANNEL_ID: "nope" })).toEqual(["INVITE_MAIN_CHANNEL_ID is not a valid Slack channel id"]);
  });

  test("the review channel may be listed as silenced; silence then wins for every channel rule", () => {
    expect(problemsOf({ ...base, REVIEW_CHANNEL_ID: REVIEW, SILENCED_CHANNEL_IDS: REVIEW })).toEqual([]);
  });
});
