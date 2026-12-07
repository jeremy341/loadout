import { describe, expect, test } from "bun:test";
import { isQuietChannel, isReviewChannel, isSilencedChannel } from "./silence";

const SILENCED = "C0000000SIL1";
const REVIEW = "C0000000REV1";
const OTHER = "C0000000OTH1";

describe("silenced and review channel predicates", () => {
  test("a channel is silenced only when it is on the list", () => {
    expect(isSilencedChannel(SILENCED, { silencedChannelIds: [SILENCED] })).toBe(true);
    expect(isSilencedChannel(OTHER, { silencedChannelIds: [SILENCED] })).toBe(false);
    expect(isSilencedChannel(SILENCED, {})).toBe(false);
  });

  test("the review channel is the one named; an empty setting names none", () => {
    expect(isReviewChannel(REVIEW, { reviewChannelId: REVIEW })).toBe(true);
    expect(isReviewChannel(OTHER, { reviewChannelId: REVIEW })).toBe(false);
    expect(isReviewChannel("", { reviewChannelId: "" })).toBe(false);
  });

  test("quiet means silenced or review, for name-triggered requests", () => {
    expect(isQuietChannel(SILENCED, { silencedChannelIds: [SILENCED], reviewChannelId: REVIEW })).toBe(true);
    expect(isQuietChannel(REVIEW, { silencedChannelIds: [SILENCED], reviewChannelId: REVIEW })).toBe(true);
    expect(isQuietChannel(OTHER, { silencedChannelIds: [SILENCED], reviewChannelId: REVIEW })).toBe(false);
  });
});
